using System.Security.Cryptography;
using System.Text;
using Microsoft.Net.Http.Headers;

namespace SaBai.API.Storage;

/// <summary>
/// Lets a browser keep its copy of a stored file (a photo, a clinical file) instead of
/// downloading it again each time it is shown.
///
/// A stored object never changes under its key: replacing a photo stores it under a new key. So
/// the key identifies the content, and a hash of it is the response's <c>ETag</c>. The browser
/// asks again every time (<c>no-cache</c>) — the session and the user's role are still checked,
/// and a replaced or deleted file is noticed at once — but when it already holds the current
/// content the answer is <c>304 Not Modified</c>, with no body and no read from storage.
/// </summary>
public static class StoredObjectCaching
{
    /// <summary>
    /// Sets the caching headers for the object stored under <paramref name="key"/> and reports
    /// whether the browser already has it; the caller then answers 304 without a body.
    /// <paramref name="variant"/> tells apart different renditions of one object (a thumbnail).
    /// </summary>
    public static bool IsNotModified(HttpContext context, string key, string variant = "")
    {
        var etag = ETag(key, variant);
        var headers = context.Response.GetTypedHeaders();
        headers.ETag = etag;
        // Private: patient data, never for a shared cache. No-cache: revalidate on every use.
        headers.CacheControl = new CacheControlHeaderValue { Private = true, NoCache = true };

        var known = context.Request.GetTypedHeaders().IfNoneMatch;
        return known.Any(candidate =>
            candidate.Equals(EntityTagHeaderValue.Any) || candidate.Compare(etag, useStrongComparison: false)
        );
    }

    /// <summary>The entity tag of a stored object; it does not reveal the storage key.</summary>
    public static EntityTagHeaderValue ETag(string key, string variant = "")
    {
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes($"{variant}\n{key}"));
        return new EntityTagHeaderValue($"\"{Convert.ToHexStringLower(hash.AsSpan(0, 16))}\"");
    }
}
