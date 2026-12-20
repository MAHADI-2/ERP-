const CODE128_PATTERNS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
];

export function code128Bars(value) {
  const text = String(value || "");
  if (!text || [...text].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) > 126)) {
    throw new Error("Code 128 labels require printable ASCII text.");
  }
  const values = [...text].map((char) => char.charCodeAt(0) - 32);
  const checksum = values.reduce((sum, code, index) => sum + code * (index + 1), 104) % 103;
  const codes = [104, ...values, checksum, 106];
  const bars = [];
  let x = 0;
  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code];
    if (!pattern) throw new Error("The barcode value cannot be encoded.");
    for (let index = 0; index < pattern.length; index += 1) {
      const width = Number(pattern[index]);
      if (index % 2 === 0) bars.push({ x, width });
      x += width;
    }
  }
  return { bars, width: x };
}

const gfMultiply = (a, b) => {
  let result = 0;
  while (b) {
    if (b & 1) result ^= a;
    a <<= 1;
    if (a & 0x100) a ^= 0x11d;
    b >>>= 1;
  }
  return result;
};

const makeQrCodewords = (bytes) => {
  if (bytes.length > 32) throw new Error("QR labels support up to 32 UTF-8 bytes.");
  const bits = [];
  const append = (value, length) => {
    for (let bit = length - 1; bit >= 0; bit -= 1) bits.push((value >>> bit) & 1);
  };
  append(0b0100, 4);
  append(bytes.length, 8);
  for (const byte of bytes) append(byte, 8);
  for (let i = 0; i < Math.min(4, 272 - bits.length); i += 1) bits.push(0);
  while (bits.length % 8) bits.push(0);

  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    data.push(bits.slice(i, i + 8).reduce((value, bit) => (value << 1) | bit, 0));
  }
  for (let pad = 0; data.length < 34; pad += 1) data.push(pad % 2 === 0 ? 0xec : 0x11);

  let generator = [1];
  let root = 1;
  for (let i = 0; i < 10; i += 1) {
    const next = new Array(generator.length + 1).fill(0);
    for (let j = 0; j < generator.length; j += 1) {
      next[j] ^= generator[j];
      next[j + 1] ^= gfMultiply(generator[j], root);
    }
    generator = next;
    root = gfMultiply(root, 2);
  }
  const remainder = new Array(10).fill(0);
  for (const byte of data) {
    const factor = byte ^ remainder[0];
    for (let i = 0; i < remainder.length - 1; i += 1) {
      remainder[i] = remainder[i + 1] ^ gfMultiply(generator[i + 1], factor);
    }
    remainder[remainder.length - 1] = gfMultiply(generator[remainder.length], factor);
  }
  return [...data, ...remainder];
};

const qrMask = (mask, x, y) => {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
    case 5: return (x * y) % 2 + (x * y) % 3 === 0;
    case 6: return ((x * y) % 2 + (x * y) % 3) % 2 === 0;
    default: return ((x + y) % 2 + (x * y) % 3) % 2 === 0;
  }
};

const formatBits = (mask) => {
  const data = (1 << 3) | mask;
  let remainder = data;
  for (let i = 0; i < 10; i += 1) {
    remainder = (remainder << 1) ^ ((remainder >>> 9) * 0x537);
  }
  return ((data << 10) | remainder) ^ 0x5412;
};

const qrPenalty = (matrix) => {
  const size = matrix.length;
  let score = 0;
  const scoreLine = (line) => {
    let runColor = line[0];
    let runLength = 1;
    let lineScore = 0;
    for (let i = 1; i <= line.length; i += 1) {
      if (i < line.length && line[i] === runColor) runLength += 1;
      else {
        if (runLength >= 5) lineScore += 3 + runLength - 5;
        if (i < line.length) {
          runColor = line[i];
          runLength = 1;
        }
      }
    }
    const pattern = line.map((cell) => (cell ? "1" : "0")).join("");
    for (let i = 0; i <= pattern.length - 11; i += 1) {
      const window = pattern.slice(i, i + 11);
      if (window === "00001011101" || window === "10111010000") lineScore += 40;
    }
    return lineScore;
  };
  for (let y = 0; y < size; y += 1) score += scoreLine(matrix[y]);
  for (let x = 0; x < size; x += 1) score += scoreLine(matrix.map((row) => row[x]));
  for (let y = 0; y < size - 1; y += 1) {
    for (let x = 0; x < size - 1; x += 1) {
      const value = matrix[y][x];
      if (matrix[y][x + 1] === value && matrix[y + 1][x] === value && matrix[y + 1][x + 1] === value) score += 3;
    }
  }
  const dark = matrix.flat().filter(Boolean).length;
  score += Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5) * 10;
  return score;
};

export function qrCodeMatrix(value) {
  const bytes = [...new TextEncoder().encode(String(value || ""))];
  if (bytes.length === 0) throw new Error("QR labels require a non-empty value.");
  const codewords = makeQrCodewords(bytes);
  const size = 25;
  const base = Array.from({ length: size }, () => new Array(size).fill(false));
  const functionModules = Array.from({ length: size }, () => new Array(size).fill(false));
  const setFunction = (x, y, dark) => {
    if (x >= 0 && y >= 0 && x < size && y < size) {
      base[y][x] = dark;
      functionModules[y][x] = true;
    }
  };
  const drawFinder = (centerX, centerY) => {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const distance = Math.max(Math.abs(dx), Math.abs(dy));
        setFunction(centerX + dx, centerY + dy, distance !== 2 && distance !== 4);
      }
    }
  };
  drawFinder(3, 3);
  drawFinder(size - 4, 3);
  drawFinder(3, size - 4);
  for (let i = 0; i < size; i += 1) {
    if (!functionModules[6][i]) setFunction(i, 6, i % 2 === 0);
    if (!functionModules[i][6]) setFunction(6, i, i % 2 === 0);
  }
  for (let dy = -2; dy <= 2; dy += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      setFunction(18 + dx, 18 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
  const formatPositions = [
    ...Array.from({ length: 6 }, (_, i) => [8, i]),
    [8, 7], [8, 8], [7, 8],
    ...Array.from({ length: 6 }, (_, i) => [5 - i, 8]),
    ...Array.from({ length: 8 }, (_, i) => [size - 1 - i, 8]),
    ...Array.from({ length: 7 }, (_, i) => [8, size - 7 + i]),
  ];
  for (const [x, y] of formatPositions) setFunction(x, y, false);
  setFunction(8, size - 8, true);

  const dataBits = codewords.flatMap((byte) =>
    Array.from({ length: 8 }, (_, bit) => (byte >>> (7 - bit)) & 1)
  );
  let bitIndex = 0;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vertical = 0; vertical < size; vertical += 1) {
      const y = upward ? size - 1 - vertical : vertical;
      for (let offset = 0; offset < 2; offset += 1) {
        const x = right - offset;
        if (!functionModules[y][x]) {
          base[y][x] = bitIndex < dataBits.length ? dataBits[bitIndex] === 1 : false;
          bitIndex += 1;
        }
      }
    }
    upward = !upward;
  }

  let best = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask += 1) {
    const matrix = base.map((row) => row.slice());
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        if (!functionModules[y][x] && qrMask(mask, x, y)) matrix[y][x] = !matrix[y][x];
      }
    }
    const bits = formatBits(mask);
    for (let i = 0; i < formatPositions.length; i += 1) {
      const [x, y] = formatPositions[i];
      matrix[y][x] = ((bits >>> i) & 1) !== 0;
    }
    matrix[size - 8][8] = true;
    const score = qrPenalty(matrix);
    if (score < bestScore) {
      best = matrix;
      bestScore = score;
    }
  }
  return best;
}
