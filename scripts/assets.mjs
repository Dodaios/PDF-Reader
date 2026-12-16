import { cp, mkdir, writeFile, copyFile } from 'node:fs/promises'
import { createWriteStream } from 'node:fs'
import { finished } from 'node:stream/promises'
import sharp from 'sharp'
import PDFDocument from 'pdfkit'
import { landscape } from './landscape.mjs'

await mkdir('public', { recursive: true })
await copyFile('node_modules/@cantoo/pdf-lib/LICENSE.md', 'public/pdf-lib-LICENSE.txt')
for (const dir of ['cmaps', 'standard_fonts', 'iccs', 'wasm']) {
  await cp('node_modules/pdfjs-dist/' + dir, 'public/' + dir, { recursive: true })
}
for (const [name, dir] of Object.entries({
  PDFjs: 'pdfjs-dist',
  Geist: '@fontsource-variable/geist',
  'DM-Sans': '@fontsource/dm-sans',
  'DM-Serif-Display': '@fontsource/dm-serif-display',
  React: 'react',
  'React-DOM': 'react-dom',
  Lucide: 'lucide-react',
}))
  await copyFile('node_modules/' + dir + '/LICENSE', 'public/' + name + '-LICENSE.txt')
const logo =
  '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 40 40"><rect width="40" height="40" rx="11" fill="#db472d"/><path fill="#fff" d="M10 8h13l7 7v17H10z"/><path fill="#ffb5a4" d="M23 8v7h7z"/><path fill="none" stroke="#dc462d" stroke-width="2.1" stroke-linecap="round" d="M15 20h10m-10 5h7"/></svg>'
await writeFile('public/reader.svg', logo)
for (const size of [192, 512])
  await sharp(Buffer.from(logo))
    .resize(size)
    .png()
    .toFile('public/icon-' + size + '.png')
await writeFile(
  'public/manifest.webmanifest',
  JSON.stringify({
    name: 'PDF Reader by Dodaios',
    short_name: 'PDF Reader',
    id: '/',
    start_url: '/',
    scope: '/',
    lang: 'en',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    icons: [192, 512].map((size) => ({
      src: '/icon-' + size + '.png',
      sizes: size + 'x' + size,
      type: 'image/png',
    })),
  }),
)

const chapters = [
  [
    'A valley in transition',
    'Field notes',
    'In this fictional survey, teams followed the same mountain path from the valley floor to the edge of the ice. Their notebooks tell a story of shorter winters and an earlier spring.',
    'The route connects 12 monitoring stations across three elevations. Each station tracks snow cover, flowering dates and visits from large mammals.',
    'The most visible shift is in the timing of water. Streams once fed by late snow now reach their highest flow before the meadows turn green.',
    'The field team recommends keeping the river corridor open, restoring wet meadows and recording the first day of snowmelt every spring.',
  ],
  [
    'The retreating ice',
    'Water',
    'The upper glacier retreated 42 metres during the five years of the survey. A ring of pale stones shows where the ice once reached the lake.',
    'Between April and June, snowmelt supplied most of the water entering the upper basin. By late August the stream below the glacier was shallow enough to cross on foot.',
    'A pair of shaded pools held cold water through the hottest weeks. Both pools sheltered insects and small fish when the main channel warmed.',
    'The next survey will pair stream gauges with daily photographs of the ice margin to separate seasonal changes from longer trends.',
  ],
  [
    'Where the ibex roam',
    'Wildlife',
    'The alpine ibex moves between sunny rock ledges and cool slopes. The team recorded 38 ibex above the tree line in July, up from 24 in May.',
    'At dawn the herds crossed a narrow saddle. Two young animals stayed close to the rocks while the older animals grazed in an open meadow.',
    'A quiet corridor between the cliffs and the stream gave the ibex a route away from busy walking trails.',
    'Moving one trail marker back from the ridge could leave this crossing undisturbed through the summer.',
  ],
  [
    'An earlier spring',
    'Meadows',
    'The first crocuses opened 11 days earlier than at the start of the survey. Snowmelt reached the sheltered meadow long before it reached the northern slope.',
    'In the lower plots, bees appeared just as the first flowers opened. At higher elevations some flowers had already faded before the first visits.',
    'The team mapped 27 plant species along the path. Small wet hollows held the greatest variety, even after three weeks without rain.',
    'Leaving strips of grass uncut until late summer would give insects time to reach the next patch of flowers.',
  ],
  [
    'Downstream together',
    'Communities',
    'A village reservoir fills with water from the upper basin. An earlier peak in snowmelt leaves less water available when the farms need it in August.',
    'The community restored two side channels and planted willows on 800 metres of stream bank. The new roots hold soil in place when heavy rain arrives.',
    'Farmers now read the stream gauge together each Monday. They use those observations to share irrigation time between the orchards and the pasture.',
    'One wet season cannot establish a trend. The village will maintain the same monitoring schedule for another five years.',
  ],
  [
    'A path to recovery',
    'Recommendations',
    'Protect the crossings used by wildlife, then reconnect wet meadows along the stream. These two steps would give animals and plants space to adapt.',
    'Prioritize the narrow saddle for seasonal trail diversions. Count each ibex crossing before opening the new path and repeat the count after the change.',
    'Place three new temperature sensors below the glacier. Record water levels every week and keep the raw measurements with the field notes.',
    'Review the results with residents in October. Their observations can help distinguish a lasting change from a single unusual summer.',
  ],
  [
    'How to read the data',
    'Methods',
    'All names, observations and measurements in this sample are fictional. This document demonstrates the reader and should not be used as scientific evidence.',
    'Observers visited each station twice a month from April to September. They recorded the local time, weather and visibility before making a count.',
    'The wildlife counts describe sightings along one route. The same animal may appear more than once, and animals away from the trail may go unseen.',
    'The resulting records illustrate how to compare passages across a document. Figures are examples and do not describe an actual mountain range.',
  ],
]
const pdf = new PDFDocument({
  size: [600, 760],
  margin: 0,
  info: {
    Title: 'The Living Alps',
    Author: 'PDF Reader sample',
    CreationDate: new Date('2026-01-01T00:00:00Z'),
  },
})
const stream = pdf.pipe(createWriteStream('public/the-living-alps.pdf'))
for (const [family, weight, name] of [
  ['dm-serif-display', 400, 'title'],
  ['dm-sans', 400, 'body'],
  ['dm-sans', 700, 'bold'],
]) {
  pdf.registerFont(
    name,
    'node_modules/@fontsource/' + family + '/files/' + family + '-latin-' + weight + '-normal.woff',
  )
}
const ink = '#192f30',
  red = '#c13f23',
  paper = '#f8f2e5'
const art = await landscape()
const label = (s, x, y, color = ink) =>
  pdf
    .fillColor(color)
    .font('bold')
    .fontSize(10)
    .text(s, x, y, { characterSpacing: 1.55, lineBreak: false })
const line = (y, c) => pdf.moveTo(50, y).lineTo(550, y).lineWidth(0.75).stroke(c)
pdf.image(art, 0, 0, { width: 600 })
pdf.path('M50 54L60 37L65 45L69 39L79 54H50 M56 51H65L60 43Z').fill(red, 'even-odd')
label('ALPINE OBSERVATORY', 89, 39)
label('FIELD REPORT   /   2026', 410, 39)
line(76, ink)
pdf
  .font('title')
  .fontSize(73)
  .fillColor(ink)
  .text('The Living Alps', 48, 97, { lineBreak: false, characterSpacing: -1.9 })
pdf
  .font('body')
  .fontSize(17)
  .text('Water, wildlife and a changing mountain landscape', 52, 191, { lineBreak: false })
line(687, '#b3c2b9')
label('ECOLOGY SERIES     /     VOL. 01', 50, 707, paper)
label('SAMPLE EDITION', 443, 707, paper)
for (const [i, [heading, section, ...paragraphs]] of chapters.entries()) {
  pdf.addPage()
  pdf.rect(0, 0, 600, 760).fill('#fffdf7')
  label('THE LIVING ALPS', 50, 38)
  label('0' + (i + 1) + '    /    ' + section.toUpperCase(), 376, 38, red)
  line(69, ink)
  pdf
    .font('title')
    .fontSize(44)
    .fillColor(ink)
    .text(heading, 48, 93, { lineBreak: false, characterSpacing: -0.8 })
  pdf.font('body').fontSize(18).text(paragraphs[0], 50, 161, { width: 500, lineGap: 3 })
  const y = pdf.y + 20
  if (i % 2 === 0) {
    pdf
      .save()
      .rect(50, y, 500, 118)
      .clip()
      .image(art, 50, y - (i % 3 === 0 ? 215 : 303), { width: 500 })
      .restore()
  } else {
    pdf.rect(50, y, 500, 118).fill('#ebefe7')
    pdf
      .fillColor(ink)
      .font('title')
      .fontSize(30)
      .text(['', '42 metres', '', '11 days', '', '3 sensors'][i], 72, y + 25)
    label(['', 'ICE RETREAT', '', 'FIRST BLOOM', '', 'MONITORING'][i], 73, y + 72)
    const series = i === 5 ? [26, 43, 72] : [39, 52, 48, 68, 61, 72, 81, 92]
    series.forEach((v, n) =>
      pdf.rect(284 + n * 30, y + 103 - v, 20, v).fill(n === series.length - 1 ? red : '#436869'),
    )
  }
  let top = y + 143
  for (const p of paragraphs.slice(1)) {
    pdf.fillColor(ink).font('body').fontSize(14.5).text(p, 50, top, { width: 500, lineGap: 3 })
    top = pdf.y + 13
  }
  if (top > 701) throw Error('Body overflow on ' + heading + ' at ' + top)
  line(692, ink)
  label('ALPINE OBSERVATORY     /     SAMPLE EDITION', 50, 709)
  label('0' + (i + 2), 532, 709)
}
pdf.end()
await finished(stream)
