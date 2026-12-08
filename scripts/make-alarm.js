const fs = require("fs");
const path = require("path");

const rate = 22050;
const freq = 880;
const samples = [];

const tone = (sec) => {
  const n = Math.floor(rate * sec);
  for (let i = 0; i < n; i++) {
    const fade = Math.min(1, i / 400, (n - i) / 400);
    samples.push(Math.sin((2 * Math.PI * freq * i) / rate) * 0.8 * fade);
  }
};
const silence = (sec) => {
  for (let i = 0; i < Math.floor(rate * sec); i++) samples.push(0);
};

for (let b = 0; b < 4; b++) {
  tone(0.22);
  silence(0.12);
}
silence(0.7);

const data = Buffer.alloc(samples.length * 2);
samples.forEach((s, i) => data.writeInt16LE(Math.round(s * 32767), i * 2));

const header = Buffer.alloc(44);
header.write("RIFF", 0);
header.writeUInt32LE(36 + data.length, 4);
header.write("WAVE", 8);
header.write("fmt ", 12);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20);
header.writeUInt16LE(1, 22);
header.writeUInt32LE(rate, 24);
header.writeUInt32LE(rate * 2, 28);
header.writeUInt16LE(2, 32);
header.writeUInt16LE(16, 34);
header.write("data", 36);
header.writeUInt32LE(data.length, 40);

const wav = Buffer.concat([header, data]);
const out = path.join(__dirname, "..", "src", "assets", "alarmSound.ts");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(
  out,
  `export const ALARM_URI = "data:audio/wav;base64,${wav.toString("base64")}";\n`
);
console.log("Created", out);