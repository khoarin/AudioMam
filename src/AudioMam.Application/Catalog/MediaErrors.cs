namespace AudioMam.Application.Catalog;

/// <summary>Sprint 9 media failures. Like the Sprint 8 catalog errors, these are Application-level
/// exception types the API maps to RFC 7807 problems with stable, locale-independent codes.</summary>
public sealed class UnsupportedMediaFormatException()
    : Exception("The content is not PCM WAV, BWF, or MPEG-1 Layer II.");

public sealed class CorruptMediaException(string reason)
    : Exception($"The audio content is corrupt or truncated: {reason}");

public sealed class MediaTooLargeException(long maxBytes)
    : Exception($"The upload exceeds the maximum of {maxBytes} bytes.")
{
    public long MaxBytes { get; } = maxBytes;
}

public sealed class MediaNameExhaustedException(string name)
    : Exception($"No unique name could be derived from '{name}'.");

public sealed class NoMediaException(Guid fileId)
    : Exception($"File entry '{fileId}' has no media.");

/// <summary>Sprint 19 (feature 027): recording targeted a file that already has media. A non-empty
/// target is never overwritten (FR-013); the reserved-file flow attaches media only to an empty entry.</summary>
public sealed class FileAlreadyHasMediaException(Guid fileId)
    : Exception($"File entry '{fileId}' already has media and cannot be recorded into.")
{
    public Guid FileId { get; } = fileId;
}

/// <summary>Sprint 12 (feature 019): the stored content could not be transcoded to the requested
/// delivery format (corrupt/unexpected content, or the encoder failed).</summary>
public sealed class TranscodeFailedException(string reason)
    : Exception($"The audio could not be transcoded: {reason}");

/// <summary>Sprint 12 (feature 019): the watch-folder export drop-folder is unconfigured,
/// unreachable, or not writable, so nothing was written.</summary>
public sealed class ExportSinkUnavailableException(string reason)
    : Exception($"The export destination is unavailable: {reason}");
