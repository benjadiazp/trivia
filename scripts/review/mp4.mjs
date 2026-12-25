// Lays H.264 frames (WebCodecs, avc1 with its avcC) into an MP4 with one
// frame every 1/fps s. Chrome's own MediaRecorder writes a varying frame rate,
// and a reviewer that seeks by time then lands on the wrong frame.
const u32 = (...n) => {
  const b = Buffer.alloc(4 * n.length);
  n.forEach((v, i) => b.writeUInt32BE(v >>> 0, i * 4));
  return b;
};
const u16 = (...n) => {
  const b = Buffer.alloc(2 * n.length);
  n.forEach((v, i) => b.writeUInt16BE(v, i * 2));
  return b;
};
const box = (type, ...parts) => {
  const body = Buffer.concat(parts);
  return Buffer.concat([u32(body.length + 8), Buffer.from(type, "latin1"), body]);
};
const UNITY = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

/** `sizes` and `keys`: each frame's bytes in `data`, and the numbers (from 0) of the key frames. */
export function mp4({ data, sizes, keys, avcC, width, height, fps }) {
  const n = sizes.length;
  // The movie counts in milliseconds, the track in frames.
  const ms = Math.round((n * 1000) / fps);
  const entry = box("avc1", u32(0), u16(0, 1), Buffer.alloc(16), u16(width, height), u32(0x480000, 0x480000, 0), u16(1), Buffer.alloc(32), u16(24, 0xffff), box("avcC", avcC));
  const build = (at) =>
    box(
      "moov",
      box("mvhd", u32(0, 0, 0, 1000, ms, 0x10000), u16(0x100, 0), u32(0, 0), UNITY, Buffer.alloc(24), u32(2)),
      box(
        "trak",
        box("tkhd", u32(3, 0, 0, 1, 0, ms, 0, 0), u16(0, 0, 0, 0), UNITY, u32(width * 65536, height * 65536)),
        box(
          "mdia",
          box("mdhd", u32(0, 0, 0, fps, n), u16(0x55c4, 0)),
          box("hdlr", u32(0, 0), Buffer.from("vide"), Buffer.alloc(12), Buffer.from("video\0")),
          box(
            "minf",
            box("vmhd", u32(1), Buffer.alloc(8)),
            box("dinf", box("dref", u32(0, 1), box("url ", u32(1)))),
            box("stbl", box("stsd", u32(0, 1), entry), box("stts", u32(0, 1, n, 1)), box("stss", u32(0, keys.length, ...keys.map((k) => k + 1))), box("stsc", u32(0, 1, 1, n, 1)), box("stsz", u32(0, 0, n, ...sizes)), box("stco", u32(0, 1, at)))
          )
        )
      )
    );
  const head = box("ftyp", Buffer.from("isom"), u32(512), Buffer.from("isomiso2avc1mp41"));
  return Buffer.concat([head, build(head.length + build(0).length + 8), box("mdat", data)]);
}
