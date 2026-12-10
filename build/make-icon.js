const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const sizes = [16, 24, 32, 48, 64, 128, 256];
const svgPath = path.join(__dirname, 'icon.svg');
const outIco = path.join(__dirname, 'icon.ico');
const outPng = path.join(__dirname, 'icon.png');

function buildIco(pngBuffers) {
  const count = pngBuffers.length;
  const headerSize = 6;
  const dirEntrySize = 16;
  let offset = headerSize + dirEntrySize * count;

  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  const imageBuffers = [];

  for (const { size, buffer } of pngBuffers) {
    const entry = Buffer.alloc(dirEntrySize);
    entry.writeUInt8(size >= 256 ? 0 : size, 0); // width (0 = 256)
    entry.writeUInt8(size >= 256 ? 0 : size, 1); // height (0 = 256)
    entry.writeUInt8(0, 2); // color palette
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(buffer.length, 8); // size of image data
    entry.writeUInt32LE(offset, 12); // offset of image data
    offset += buffer.length;
    dirEntries.push(entry);
    imageBuffers.push(buffer);
  }

  return Buffer.concat([header, ...dirEntries, ...imageBuffers]);
}

async function main() {
  const svg = fs.readFileSync(svgPath);
  const pngBuffers = [];

  for (const size of sizes) {
    const buffer = await sharp(svg, { density: 384 }).resize(size, size).png().toBuffer();
    pngBuffers.push({ size, buffer });
  }

  fs.writeFileSync(outIco, buildIco(pngBuffers));
  console.log('Wrote', outIco);

  // Also export a 512px PNG for use as the runtime window icon / app icon on other platforms
  const png512 = await sharp(svg, { density: 384 }).resize(512, 512).png().toBuffer();
  fs.writeFileSync(outPng, png512);
  console.log('Wrote', outPng);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
