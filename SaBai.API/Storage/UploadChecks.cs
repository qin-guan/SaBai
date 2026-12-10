using SaBai.API.Domain;

namespace SaBai.API.Storage;

/// <summary>The checks every uploaded file passes before it is stored, whatever it is for.</summary>
public static class UploadChecks
{
    /// <summary>
    /// The upload's file name and its type (PDF, JPEG, PNG or DOCX), read from its bytes.
    /// Throws <see cref="BadRequestException"/> for a file with no name, no content, too much
    /// content, another type, or an extension that does not match its content.
    /// </summary>
    public static async Task<(string FileName, string ContentType)> ValidateAsync(
        IFormFile upload,
        CancellationToken ct
    )
    {
        var fileName = Path.GetFileName(upload.FileName);
        if (string.IsNullOrWhiteSpace(fileName))
        {
            throw new BadRequestException("No name provided.");
        }

        if (fileName.Length > 255)
        {
            throw new BadRequestException("File name is too long.");
        }

        if (upload.Length == 0)
        {
            throw new BadRequestException($"{fileName} - File is empty.");
        }

        if (upload.Length > StoredFile.MaxBytes)
        {
            throw new BadRequestException($"{fileName} - File is too large.");
        }

        // The type comes from the file's bytes; the client's Content-Type is ignored.
        string? contentType;
        await using (var sniff = upload.OpenReadStream())
        {
            contentType = await FileSignatures.DetectAsync(sniff, ct);
        }

        if (contentType is null || !StoredFile.AllowedContentTypes.Contains(contentType))
        {
            throw new BadRequestException(
                $"{fileName} - Only PDF, JPEG, PNG and DOCX files are allowed."
            );
        }

        if (!FileSignatures.HasExtensionFor(contentType, fileName))
        {
            throw new BadRequestException(
                $"{fileName} - The file extension does not match its content ({FileSignatures.ExtensionFor(contentType)})."
            );
        }

        return (fileName, contentType);
    }
}
