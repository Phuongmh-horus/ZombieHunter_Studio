// Origin: AgeEvolution_Studio/pipeline/unity/textures.mjs decodeTga (copied 2026-11-30, incl. 16-bit A1R5G5B5).
/** Giải mã TGA (không nén/RLE, 8/24/32 bit) thành RGBA thô. */
export function decodeTga(buffer) {
  const idLength = buffer[0];
  const colorMapType = buffer[1];
  const imageType = buffer[2];
  const colorMapLength = buffer.readUInt16LE(5);
  const colorMapDepth = buffer[7];
  const width = buffer.readUInt16LE(12);
  const height = buffer.readUInt16LE(14);
  const bpp = buffer[16];
  const descriptor = buffer[17];
  if (![2, 3, 10, 11].includes(imageType) || colorMapType !== 0) {
    throw new Error(`TGA kiểu ${imageType} chưa được hỗ trợ`);
  }
  const bytesPerPixel = bpp / 8;
  let offset = 18 + idLength + colorMapLength * (colorMapDepth / 8);
  const pixels = Buffer.alloc(width * height * 4);
  const rle = imageType >= 9;
  const topToBottom = (descriptor & 0x20) !== 0;
  const put = (i, source, at) => {
    const y = Math.floor(i / width);
    const x = i % width;
    const row = topToBottom ? y : height - 1 - y;
    const o = (row * width + x) * 4;
    if (bytesPerPixel === 1) {
      pixels[o] = pixels[o + 1] = pixels[o + 2] = source[at];
      pixels[o + 3] = 255;
    } else if (bytesPerPixel === 2) {
      // 16 bit A1R5G5B5 (T_finish.tga): trước đây đọc như 24 bit -> sọc cam/đỏ thay vì đen/trắng/đỏ.
      const v = source.readUInt16LE(at);
      pixels[o] = (((v >> 10) & 31) * 255) / 31;
      pixels[o + 1] = (((v >> 5) & 31) * 255) / 31;
      pixels[o + 2] = ((v & 31) * 255) / 31;
      // Bit alpha của file này luôn 0 mà game vẫn hiện đặc: coi như không có alpha.
      pixels[o + 3] = 255;
    } else {
      pixels[o] = source[at + 2];
      pixels[o + 1] = source[at + 1];
      pixels[o + 2] = source[at];
      pixels[o + 3] = bytesPerPixel === 4 ? source[at + 3] : 255;
    }
  };
  let pixel = 0;
  const total = width * height;
  while (pixel < total) {
    if (!rle) {
      put(pixel++, buffer, offset);
      offset += bytesPerPixel;
      continue;
    }
    const header = buffer[offset++];
    const count = (header & 0x7f) + 1;
    if (header & 0x80) {
      for (let k = 0; k < count && pixel < total; k++) {
        put(pixel++, buffer, offset);
      }
      offset += bytesPerPixel;
    } else {
      for (let k = 0; k < count && pixel < total; k++) {
        put(pixel++, buffer, offset);
        offset += bytesPerPixel;
      }
    }
  }
  return { data: pixels, width, height };
}
