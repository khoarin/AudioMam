# Deterministic generator for the standard sample fixture set (Sprint 9, constitution Principle II).
# Run from anywhere: powershell -ExecutionPolicy Bypass -File generate-samples.ps1
# Outputs (into this script's directory):
#   sample-pcm.wav       ~5 s 48 kHz / 16-bit stereo PCM WAV (440 Hz left, 554 Hz right)
#   sample-bwf.wav       same audio + BWF bext chunk (v1) with a Vietnamese-diacritic Description
#   sample-mp2.mp2       ~5 s 48 kHz 256 kbps MPEG-1 Layer II, stereo — silent but bitstream-legal
#                        (all-zero bit allocation; every frame header valid). NOTE: swap in the
#                        project's real broadcast MP2 sample for listening checks (T052).
#   sample-truncated.wav corrupt variant: valid RIFF/fmt header, data chunk cut short mid-declaration
#   sample-corrupt.mp2   corrupt variant: no valid MPEG frame sync anywhere
#   sample-fake.wav      unsupported variant: plain text content behind a .wav name
# The output is byte-for-byte deterministic (no timestamps, no randomness).

$ErrorActionPreference = 'Stop'
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path

Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Text;

public static class SampleGen
{
    const int Rate = 48000, Seconds = 5, Channels = 2, BytesPerSample = 2;

    static byte[] Pcm()
    {
        var data = new byte[Rate * Seconds * Channels * BytesPerSample];
        for (int i = 0; i < Rate * Seconds; i++)
        {
            short l = (short)(Math.Sin(2 * Math.PI * 440.0 * i / Rate) * 12000);
            short r = (short)(Math.Sin(2 * Math.PI * 554.365 * i / Rate) * 12000);
            int o = i * 4;
            data[o] = (byte)l; data[o + 1] = (byte)(l >> 8);
            data[o + 2] = (byte)r; data[o + 3] = (byte)(r >> 8);
        }
        return data;
    }

    static void Chunk(BinaryWriter w, string id, byte[] body)
    {
        w.Write(Encoding.ASCII.GetBytes(id));
        w.Write(body.Length);
        w.Write(body);
        if (body.Length % 2 == 1) w.Write((byte)0); // RIFF word alignment pad
    }

    static byte[] FmtBody()
    {
        var ms = new MemoryStream(); var w = new BinaryWriter(ms);
        w.Write((short)1);                          // PCM
        w.Write((short)Channels);
        w.Write(Rate);
        w.Write(Rate * Channels * BytesPerSample);  // byte rate
        w.Write((short)(Channels * BytesPerSample));// block align
        w.Write((short)(BytesPerSample * 8));       // bits per sample
        return ms.ToArray();
    }

    static byte[] BextBody(string description)
    {
        var body = new byte[602];                   // bext v1, no coding history
        var desc = Encoding.UTF8.GetBytes(description);
        Array.Copy(desc, body, Math.Min(desc.Length, 256));
        var orig = Encoding.UTF8.GetBytes("AudioMam");
        Array.Copy(orig, 0, body, 256, orig.Length);            // Originator (32)
        var oref = Encoding.ASCII.GetBytes("AM-SAMPLE-0001");
        Array.Copy(oref, 0, body, 288, oref.Length);            // OriginatorReference (32)
        Array.Copy(Encoding.ASCII.GetBytes("2026-01-01"), 0, body, 320, 10); // OriginationDate
        Array.Copy(Encoding.ASCII.GetBytes("00:00:00"), 0, body, 330, 8);    // OriginationTime
        body[346] = 1;                              // Version = 1 (little-endian ushort at 346)
        return body;
    }

    static void WriteWav(string path, byte[] bext)
    {
        var pcm = Pcm();
        var chunks = new MemoryStream(); var cw = new BinaryWriter(chunks);
        Chunk(cw, "fmt ", FmtBody());
        if (bext != null) Chunk(cw, "bext", bext);
        Chunk(cw, "data", pcm);
        using (var f = new BinaryWriter(File.Create(path)))
        {
            f.Write(Encoding.ASCII.GetBytes("RIFF"));
            f.Write((int)(4 + chunks.Length));
            f.Write(Encoding.ASCII.GetBytes("WAVE"));
            f.Write(chunks.ToArray());
        }
    }

    static void WriteMp2(string path)
    {
        // MPEG-1 Layer II, 256 kbps, 48 kHz, stereo, no CRC. Frame = 144*256000/48000 = 768 bytes,
        // 1152 samples = 24 ms per frame; 209 frames ≈ 5.016 s. Zeroed payload = zero bit
        // allocation for every subband = a legal silent frame.
        var frame = new byte[768];
        frame[0] = 0xFF; frame[1] = 0xFD; frame[2] = 0xC4; frame[3] = 0x04;
        using (var f = File.Create(path))
            for (int i = 0; i < 209; i++) f.Write(frame, 0, frame.Length);
    }

    static void WriteTruncatedWav(string path)
    {
        // Header + fmt intact; data chunk declares the full PCM size but the file stops after
        // 100 bytes of it — structurally corrupt (declared size exceeds the bytes present).
        var chunks = new MemoryStream(); var cw = new BinaryWriter(chunks);
        Chunk(cw, "fmt ", FmtBody());
        using (var f = new BinaryWriter(File.Create(path)))
        {
            f.Write(Encoding.ASCII.GetBytes("RIFF"));
            f.Write((int)(4 + chunks.Length + 8 + Rate * Seconds * Channels * BytesPerSample));
            f.Write(Encoding.ASCII.GetBytes("WAVE"));
            f.Write(chunks.ToArray());
            f.Write(Encoding.ASCII.GetBytes("data"));
            f.Write(Rate * Seconds * Channels * BytesPerSample);
            f.Write(new byte[100]);
        }
    }

    public static void Generate(string dir)
    {
        WriteWav(Path.Combine(dir, "sample-pcm.wav"), null);
        // "Mẫu âm thanh BWF – Đài phát thanh Việt Nam" as \u escapes: PowerShell 5.1 reads
        // BOM-less scripts as ANSI, so literal diacritics would double-encode.
        WriteWav(Path.Combine(dir, "sample-bwf.wav"),
            BextBody("M\u1EABu \u00E2m thanh BWF \u2013 \u0110\u00E0i ph\u00E1t thanh Vi\u1EC7t Nam"));
        WriteMp2(Path.Combine(dir, "sample-mp2.mp2"));
        WriteTruncatedWav(Path.Combine(dir, "sample-truncated.wav"));
        File.WriteAllBytes(Path.Combine(dir, "sample-corrupt.mp2"),
            Encoding.ASCII.GetBytes("this is not an mpeg stream and contains no frame sync words at all........"));
        File.WriteAllBytes(Path.Combine(dir, "sample-fake.wav"),
            Encoding.ASCII.GetBytes("plain text pretending to be a wav file - content-based detection must reject"));
    }
}
'@

[SampleGen]::Generate($dir)
Get-ChildItem $dir -File | Where-Object { $_.Name -ne 'generate-samples.ps1' } |
    ForEach-Object { '{0}  {1} bytes' -f $_.Name, $_.Length }
