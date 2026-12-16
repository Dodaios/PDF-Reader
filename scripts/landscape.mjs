// Original cut-paper illustration for the fictional report.
// A seeded ridge generator also makes the thumbnails reproducible.
import sharp from 'sharp'

export async function landscape() {
  let seed = 7463
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const between = (min, max) => min + rand() * (max - min)
  const paths = []
  function polygon(fill, points) {
    paths.push(
      '<polygon fill="' +
        fill +
        '" points="' +
        points.map(([x, y]) => x.toFixed(2) + ',' + y.toFixed(2)).join(' ') +
        '"/>',
    )
  }
  function rocky(a, b, amplitude = 0.16) {
    const [x, y] = a,
      [u, v] = b
    const length = Math.hypot(u - x, v - y)
    if (length < 2) return [a]
    const mid = [
      (x + u) / 2 + between(-1, 1) * amplitude * length * 0.46,
      (y + v) / 2 + between(-1, 1) * length * amplitude,
    ]
    return [...rocky(a, mid, amplitude), ...rocky(mid, b, amplitude)]
  }
  function ridge(points, color, roughness = 0.16) {
    const line = points.slice(1).flatMap((point, i) => rocky(points[i], point, roughness))
    polygon(color, [...line, points.at(-1), [610, 770], [-10, 770]])
    return line
  }
  // Sun, distant snow and shale.
  paths.push('<circle cx="441" cy="324" r="64" fill="#ed633d"/>')
  ridge(
    [
      [-10, 340],
      [57, 369],
      [140, 337],
      [278, 383],
      [334, 352],
      [402, 370],
      [456, 328],
      [485, 344],
      [529, 310],
      [610, 348],
    ],
    '#e3d4bc',
  )
  ridge(
    [
      [-10, 348],
      [153, 416],
      [333, 385],
      [396, 413],
      [486, 350],
      [554, 382],
      [610, 334],
    ],
    '#c5bca8',
  )
  function peak(x, y, w, h, shade, light, ice) {
    const tip = [x, y]
    const west = [x - w, y + h],
      east = [x + w * 1.28, y + h * 1.15]
    const face = rocky(tip, [x - w * 0.25, y + h], 0.12)
    const edge = rocky(tip, west, 0.12)
    polygon(shade, [...edge, west, east, ...rocky(east, tip, 0.13)])
    polygon(light, [...edge, west, [x - w * 0.25, y + h], ...face.toReversed()])
    for (let i = 0; i < edge.length; i += 3) {
      const [a, b] = edge[i],
        depth = between(5, h * 0.44)
      const foot = [a - depth * 0.28, b + depth]
      polygon(ice, [
        ...edge.slice(i, i + 7),
        ...rocky(edge[Math.min(i + 7, edge.length - 1)], foot),
        ...rocky(foot, [a, b]),
      ])
    }
    for (let i = 0; i < face.length; i += 4) {
      const [a, b] = face[i],
        depth = between(6, h * 0.32)
      const foot = [a + depth * between(0.1, 1.4), b + depth]
      polygon(rand() > 0.74 ? ice : light, [
        ...face.slice(i, i + 3),
        ...rocky(face[Math.min(i + 3, face.length - 1)], foot),
        ...rocky(foot, [a, b]),
      ])
    }
  }
  peak(349, 325, 151, 145, '#647778', '#c0c6b7', '#fcf1d8')
  peak(120, 310, 175, 155, '#405c61', '#c2c7ba', '#fff5dc')
  peak(215, 266, 205, 217, '#304e55', '#a3b2a7', '#fcf3db')
  peak(32, 356, 175, 126, '#3a5456', '#84948a', '#e5dbc6')
  ridge(
    [
      [-10, 416],
      [74, 402],
      [166, 449],
      [246, 425],
      [343, 460],
      [470, 398],
      [512, 414],
      [610, 355],
    ],
    '#788f87',
    0.12,
  )
  ridge(
    [
      [-10, 386],
      [119, 422],
      [335, 508],
      [492, 441],
      [610, 424],
    ],
    '#547172',
    0.115,
  )
  ridge(
    [
      [-10, 479],
      [111, 481],
      [246, 510],
      [319, 488],
      [404, 470],
      [610, 386],
    ],
    '#3c6063',
    0.115,
  )
  // Small flecks over the valley.
  for (let i = 0; i < 16; i++) {
    const x = between(289, 401),
      y = between(257, 306),
      w = between(2, 6)
    polygon('#353e3a', [
      [x - w, y - 1],
      [x - 0.4 * w, y - 0.9],
      [x, y],
      [x + w * 0.6, y - w * 0.5],
      [x + w, y - w * 0.55],
      [x, y + 1.3],
    ])
  }
  ridge(
    [
      [-10, 500],
      [95, 509],
      [182, 538],
      [309, 534],
      [464, 497],
      [610, 479],
    ],
    '#95a69a',
    0.06,
  )
  polygon('#e6d9bb', [
    [0, 546],
    [395, 530],
    [530, 570],
    [0, 578],
  ])
  function pine(x, y, h, color) {
    const w = between(0.09, 0.2) * h
    const side = (sign) =>
      Array.from({ length: 24 }, (_, i) => {
        const t = (i + 1) / 24
        return [
          x + sign * w * (0.04 + t ** 0.72) * (i % 2 ? 0.54 : between(0.8, 1.25)),
          y - h + h * t * (i % 2 ? 0.92 : 1),
        ]
      })
    polygon(color, [
      ...side(-1).reverse(),
      [x, y - h],
      ...side(1),
      [x + h * 0.018, y - 3],
      [x + h * 0.018, y + h * 0.1],
      [x - h * 0.018, y + h * 0.1],
      [x - h * 0.018, y - 3],
    ])
  }
  function forest(line, color, max) {
    for (const [x, y] of ridge(line, color, 0.055)) {
      if (rand() > 0.54) pine(x, y + 3, between(0.18, 1) * max, color)
    }
  }
  forest(
    [
      [-10, 425],
      [128, 496],
      [237, 537],
      [417, 574],
      [610, 600],
    ],
    '#32575a',
    18,
  )
  forest(
    [
      [-10, 598],
      [130, 586],
      [331, 564],
      [521, 503],
      [610, 459],
    ],
    '#24454a',
    36,
  )
  forest(
    [
      [-10, 500],
      [171, 572],
      [325, 620],
      [416, 614],
      [610, 546],
    ],
    '#19383c',
    49,
  )
  forest(
    [
      [-10, 580],
      [130, 606],
      [312, 668],
      [416, 633],
      [610, 554],
    ],
    '#102b30',
    76,
  )
  for (const [x, y, h] of [
    [11, 655, 199],
    [45, 663, 212],
    [88, 663, 162],
    [133, 675, 117],
    [531, 652, 143],
    [569, 646, 212],
    [604, 656, 160],
  ])
    pine(x, y, h, '#102b30')
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="1824" viewBox="0 0 600 760"><rect width="600" height="760" fill="#f7efdc"/>' +
    paths.join('') +
    '</svg>'
  const { data, info } = await sharp(Buffer.from(svg))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  for (let i = 0; i < data.length; i += 3) {
    const grain = (rand() + rand() - 1) * (data[i] > 210 ? 13 : 27)
    for (let j = i; j < i + 3; j++) data[j] = Math.max(0, Math.min(255, data[j] + grain))
  }
  return sharp(data, { raw: info }).jpeg({ quality: 91 }).toBuffer()
}
