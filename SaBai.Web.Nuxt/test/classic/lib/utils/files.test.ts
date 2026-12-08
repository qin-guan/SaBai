// @vitest-environment jsdom
import { MAX_FILE_SIZE_BYTES } from "~/classic/lib/constants/files";
import {
  dataUrlToFile,
  fileToDataUrl,
  formatFileSize,
  getFileError,
  getImageFileError,
} from "~/classic/lib/utils/files";
import { failureMessage } from "~/classic/components/patient-documents/useUploadPatientFiles";

describe("getFileError", () => {
  it("accepts PDF, JPEG, PNG and DOCX within the size limit", () => {
    for (const type of [
      "application/pdf",
      "image/jpeg",
      "image/png",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ]) {
      expect(getFileError(1024, type)).toBeNull();
    }
    expect(getFileError(MAX_FILE_SIZE_BYTES, "application/pdf")).toBeNull();
  });

  it("rejects empty, oversized and unsupported files", () => {
    expect(getFileError(0, "application/pdf")).toBe("File is empty");
    expect(getFileError(MAX_FILE_SIZE_BYTES + 1, "application/pdf")).toBe(
      "File is too large!",
    );
    expect(getFileError(10, "text/plain")).toBe(
      "Only PDF, JPEG, PNG and DOCX files are allowed",
    );
    expect(getFileError(10, undefined)).toBe(
      "Only PDF, JPEG, PNG and DOCX files are allowed",
    );
  });
});

describe("failureMessage", () => {
  const file = new File(["x"], "a.pdf");

  it("prefixes the file name unless the message already has it", () => {
    expect(failureMessage(file, new Error("boom"))).toBe("a.pdf - boom");
    expect(failureMessage(file, new Error("a.pdf - File is empty."))).toBe(
      "a.pdf - File is empty.",
    );
  });

  it("uses the API problem detail when present", () => {
    expect(failureMessage(file, { data: { detail: "Too big" } })).toBe(
      "a.pdf - Too big",
    );
  });
});

describe("dataUrlToFile", () => {
  it("turns a data URL into a File with its mime type and bytes", async () => {
    const file = dataUrlToFile("data:image/jpeg;base64,aGVsbG8=", "p.jpg");
    expect(file.name).toBe("p.jpg");
    expect(file.type).toBe("image/jpeg");
    expect(file.size).toBe(5);
    expect(await file.text()).toBe("hello");
  });

  it("falls back to image/jpeg without a mime header", () => {
    expect(dataUrlToFile("x,aGk=", "a.jpg").type).toBe("image/jpeg");
  });
});

describe("formatFileSize", () => {
  it("uses bytes, KB and MB, accepting the API's bigint", () => {
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(1536)).toBe("1.5 KB");
    expect(formatFileSize(3 * 1024 * 1024)).toBe("3.0 MB");
    expect(formatFileSize(BigInt(2048))).toBe("2.0 KB");
  });
});

describe("getImageFileError", () => {
  it("accepts JPEG and PNG within the size limit", () => {
    expect(getImageFileError(1024, "image/jpeg")).toBeNull();
    expect(getImageFileError(MAX_FILE_SIZE_BYTES, "image/png")).toBeNull();
  });

  it("rejects empty, oversized and non-image files", () => {
    expect(getImageFileError(0, "image/png")).toBe("File is empty");
    expect(getImageFileError(MAX_FILE_SIZE_BYTES + 1, "image/png")).toBe(
      "File is too large!",
    );
    for (const type of ["application/pdf", "image/gif", undefined]) {
      expect(getImageFileError(10, type)).toBe(
        "Only JPEG and PNG images are allowed",
      );
    }
  });
});

describe("fileToDataUrl", () => {
  it("reads a file as a data URL", async () => {
    const file = new File(["hi"], "a.png", { type: "image/png" });
    await expect(fileToDataUrl(file)).resolves.toBe(
      "data:image/png;base64,aGk=",
    );
  });
});
