import "server-only";
import { BarcodeFormat, QRCodeWriter } from "@zxing/library";
import { PNG } from "pngjs";

export function ticketPng(code) {
  const size = 256;
  const matrix = new QRCodeWriter().encode(code, BarcodeFormat.QR_CODE, size, size, new Map());
  const image = new PNG({ width: size, height: size });
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const offset = (y * size + x) * 4;
      image.data.writeUInt32BE(matrix.get(x, y) ? 0x000000ff : 0xffffffff, offset);
    }
  }
  return PNG.sync.write(image);
}
