import type { input as ZodInput, output as ZodOutput, ZodType } from "zod";
import { appendErrors, get, set } from "./core";
import type { Resolver, ResolverOptions } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * `@hookform/resolvers/zod` (7.0.3) for zod 4, and the two helpers of
 * `@hookform/resolvers` it uses. Same results: the first issue of a path gives
 * that field's `{ type: <issue code>, message, ref }`, errors are nested by
 * path, and on success the values the schema parsed (transformed, defaulted,
 * unknown keys stripped) are what `handleSubmit` passes on.
 */

type ZodIssue = {
  code: string;
  message: string;
  path: (string | number | symbol)[];
  errors?: ZodIssue[][];
};

type FlatErrors = Record<string, { message: string; type: string; types?: any }>;

const setCustomValidity = (
  ref: HTMLInputElement,
  fieldPath: string,
  errors: Record<string, any>,
) => {
  if (ref && "reportValidity" in ref) {
    const error = get(errors, fieldPath);
    ref.setCustomValidity((error && error.message) || "");
    ref.reportValidity();
  }
};

const validateFieldsNatively = (
  errors: Record<string, any>,
  options: ResolverOptions,
) => {
  for (const fieldPath in options.fields) {
    const field = options.fields[fieldPath];
    if (field && field.ref && "reportValidity" in field.ref) {
      setCustomValidity(field.ref, fieldPath, errors);
    } else if (field && field.refs) {
      field.refs.forEach((ref: HTMLInputElement) =>
        setCustomValidity(ref, fieldPath, errors),
      );
    }
  }
};

const escapeBrackets = (path: string) =>
  path.replace(/\[(\d+)]/g, ".$1").replace(/[[\]]/g, "");

const isNameInFieldArray = (names: string[], name: string) => {
  const path = escapeBrackets(name).replace(/[.*+?^${}()|\\]/g, "\\$&");
  return names.some((n) => escapeBrackets(n).match(`^${path}\\.\\d+`));
};

const toNestErrors = (errors: FlatErrors, options: ResolverOptions) => {
  if (options.shouldUseNativeValidation) {
    validateFieldsNatively(errors, options);
  }
  const fieldErrors: Record<string, any> = {};
  for (const path in errors) {
    const field = get(options.fields, path);
    const error = Object.assign(errors[path] || {}, {
      ref: field && field.refs ? field.refs[0] : field && field.ref,
    });
    if (isNameInFieldArray(options.names || Object.keys(errors), path)) {
      const fieldArrayErrors = Object.assign({}, get(fieldErrors, path));
      set(fieldArrayErrors, "root", error);
      set(fieldErrors, path, fieldArrayErrors);
    } else {
      set(fieldErrors, path, error);
    }
  }
  return fieldErrors;
};

function parseZod4Issues(zodErrors: ZodIssue[], validateAllFieldCriteria: boolean) {
  const errors: FlatErrors = Object.create(null);
  for (; zodErrors.length; ) {
    const error = zodErrors[0] as ZodIssue;
    const { code, message, path } = error;
    const _path = path.join(".");

    if (!errors[_path]) {
      if (error.code === "invalid_union" && error.errors && error.errors.length > 0) {
        const unionError = error.errors.reduce((shortest, current) =>
          current.length < shortest.length ? current : shortest,
        )[0];
        errors[_path] = {
          message: unionError?.message ?? message,
          type: unionError?.code ?? code,
        };
      } else {
        errors[_path] = { message, type: code };
      }
    }

    if (error.code === "invalid_union" && error.errors) {
      error.errors.forEach((unionError) =>
        unionError.forEach((e) =>
          zodErrors.push({ ...e, path: [...path, ...e.path] }),
        ),
      );
    }

    if (validateAllFieldCriteria) {
      const types = (errors[_path] as FlatErrors[string]).types;
      const messages = types && types[error.code];
      errors[_path] = appendErrors(
        _path,
        validateAllFieldCriteria,
        errors,
        code,
        messages ? ([] as string[]).concat(messages, error.message) : error.message,
      ) as FlatErrors[string];
    }

    zodErrors.shift();
  }
  return errors;
}

const isZod4Schema = (schema: any) =>
  !!schema && "_zod" in schema && typeof schema._zod === "object";

const isZod4Error = (error: any): error is { issues: ZodIssue[] } =>
  !!error?._zod?.traits?.has("$ZodError");

/**
 * ```ts
 * const methods = useForm<Values>({ resolver: zodResolver(schema), defaultValues });
 * ```
 */
export function zodResolver<TSchema extends ZodType>(
  schema: TSchema,
  schemaOptions?: unknown,
  resolverOptions: { mode?: "async" | "sync"; raw?: boolean } = {},
): Resolver<ZodInput<TSchema> & Record<string, any>, any, ZodOutput<TSchema>> {
  if (!isZod4Schema(schema)) {
    throw new Error("Invalid input: not a Zod schema");
  }
  return async (values, _context, options) => {
    try {
      const data =
        resolverOptions.mode === "sync"
          ? schema.parse(values, schemaOptions as any)
          : await schema.parseAsync(values, schemaOptions as any);
      if (options.shouldUseNativeValidation) {
        validateFieldsNatively({}, options);
      }
      return {
        errors: {} as Record<string, never>,
        values: (resolverOptions.raw
          ? Object.assign({}, values)
          : data) as ZodOutput<TSchema>,
      };
    } catch (error) {
      if (isZod4Error(error)) {
        return {
          values: {} as Record<string, never>,
          errors: toNestErrors(
            parseZod4Issues(
              error.issues,
              !options.shouldUseNativeValidation && options.criteriaMode === "all",
            ),
            options,
          ),
        };
      }
      throw error;
    }
  };
}
