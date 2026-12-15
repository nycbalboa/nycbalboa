// Shawn's Spotify playlists organized by BPM, copied from the Google Doc
// "Swing/Balboa/Blues Playlists Organized by BPM" (tinyurl.com/swing-music-by-bpm).
// The BPM tool (/bpm) reads the songs in these playlists. A song in the "200"
// playlist is treated as 200 BPM unless you set its exact BPM in the tool.
// To add a playlist: add { bpm, id } to the right category. The id is the part
// of the Spotify link after /playlist/ and before the "?".

export const categories = [
  {
    key: 'swing',
    name: 'Swing / Balboa',
    playlists: [
      { bpm: 50, id: '1viYY2eQMIgiXExobJOmaF' },
      { bpm: 60, id: '0Hs5WkMljWbSJPDEb1VZNm' },
      { bpm: 70, id: '7h0MK6cfL67crrK5d4y2YF' },
      { bpm: 80, id: '1R3tKBJm6ckarQvg2xdd0W' },
      { bpm: 90, id: '0xpfpvSzWPj1ppWmkGqMM1' },
      { bpm: 100, id: '4vv6crYg2BWghtpRJQJOZZ' },
      { bpm: 110, id: '4zbklcmuB5vS4PuHTyVAtZ' },
      { bpm: 120, id: '0D0GTzp43fjksGFnFZihJd' },
      { bpm: 130, id: '1jJr1wHhOoRbkqrQ15ezt9' },
      { bpm: 140, id: '3Vh8X4aN22tE6GzHrt9Seu' },
      { bpm: 150, id: '41iO5SfR7T55xMEL3hDEWM' },
      { bpm: 160, id: '5e9Ygw93JHGWfOVBX4I67v' },
      { bpm: 170, id: '274yAuJjQuGSyOaYmk03Pa' },
      { bpm: 180, id: '72mn0J4wHUWBeyZGFLzrB1' },
      { bpm: 190, id: '4yKbUsGLBr6E9Ye1nwfdMH' },
      { bpm: 200, id: '3ljaIL7V5q4X4qpOuJ9mmX' },
      { bpm: 210, id: '5SBtaNzzel20eTYzb2xbeA' },
      { bpm: 220, id: '31i6Mdbt6ekeJuHcCLGYC1' },
      { bpm: 230, id: '5yWNsmk73QVXYzeG0wfnKV' },
      { bpm: 240, id: '2U0zoIetODzyUOtjD0TSpG' },
      { bpm: 250, id: '0IGGE73ENG07SbrHFcOZrZ' },
      { bpm: 260, id: '4ARTP3uS9d3rDLAhaIUpht' },
      { bpm: 270, id: '04vjSL1qetjeKHcBlXk5Rs' },
      { bpm: 280, id: '45c0aOI6Ff65qw3IP1Hgn8' },
      { bpm: 300, id: '61uZMD0kwA1MhuoOrFfnCL' },
    ],
  },
  {
    key: 'ballroomin',
    name: 'Ballroomin (blues)',
    playlists: [
      { bpm: 40, id: '5OC7wTFdFEsoZm9dRD1lrQ' },
      { bpm: 50, id: '2ijfLmgWzUPYm98A61maFN' },
      { bpm: 60, id: '5soCedMRbDjcoDevlmeubp' },
      { bpm: 70, id: '58xMOEXZ0xs26Nk05D6bXS' },
      { bpm: 80, id: '1LRirZzBWFqemFRKuyvMWa' },
      { bpm: 90, id: '2TRK3aeuXYReLxYQUopBe6' },
      { bpm: 100, id: '1WMz6gDQeZlMAMNSSC6i2N' },
      { bpm: 110, id: '6galT0qtbfzS1cIZzTQQSp' },
      { bpm: 120, id: '48V1AIYT8DTlH4sqx0ZUHt' },
    ],
  },
  {
    key: 'shuffle',
    name: 'Shuffle (blues)',
    playlists: [
      { bpm: 60, id: '0XizO9aNU5WHuhnKgkrl1N' },
      { bpm: 80, id: '2KERYKOYVNCYVpW2QcwfiR' },
      { bpm: 90, id: '2I1KxQZRXkxn0BdWgy8afm' },
      { bpm: 100, id: '4P6psthhWZQJh6RTWYlXoB' },
      { bpm: 110, id: '5hdWXolmLNS8Vel2frpqin' },
      { bpm: 120, id: '3N4owKUt9P3UeuUQERwmkQ' },
      { bpm: 130, id: '0BVXHnJrKw0BpdSWdnvGB7' },
      { bpm: 140, id: '1RdUsUCJ9HooxVHGzc8mra' },
      { bpm: 150, id: '5djafD483n3hr0v6cx1J58' },
      { bpm: 160, id: '1y7IHlVVUEyyJlzf8DoTZO' },
    ],
  },
];

// Starting points for the "spread" of tempos. Each row is a BPM range and its
// weight: a range with weight 2 gets twice the time of a range with weight 1.
// Tweak these freely.
export const presets = {
  swing: [
    {
      name: 'Balboa practice',
      order: 'mixed',
      rows: [
        { min: 150, max: 180, weight: 2 },
        { min: 190, max: 220, weight: 4 },
        { min: 230, max: 260, weight: 3 },
        { min: 270, max: 320, weight: 1 },
      ],
    },
    {
      name: 'Slow Balboa focus',
      order: 'mixed',
      rows: [
        { min: 50, max: 100, weight: 1 },
        { min: 110, max: 150, weight: 1 },
        { min: 160, max: 210, weight: 1 },
      ],
    },
    {
      name: 'Build up and cool down',
      order: 'wave',
      rows: [
        { min: 160, max: 190, weight: 3 },
        { min: 200, max: 230, weight: 4 },
        { min: 240, max: 280, weight: 3 },
      ],
    },
    {
      name: 'Ramp (slow to fast)',
      order: 'ramp',
      rows: [
        { min: 130, max: 180, weight: 3 },
        { min: 190, max: 240, weight: 4 },
        { min: 250, max: 320, weight: 3 },
      ],
    },
  ],
  ballroomin: [
    {
      name: 'Ballroomin practice',
      order: 'mixed',
      rows: [
        { min: 40, max: 60, weight: 1 },
        { min: 70, max: 90, weight: 2 },
        { min: 100, max: 120, weight: 1 },
      ],
    },
  ],
  shuffle: [
    {
      name: 'Shuffle practice',
      order: 'mixed',
      rows: [
        { min: 60, max: 90, weight: 1 },
        { min: 100, max: 130, weight: 2 },
        { min: 140, max: 160, weight: 1 },
      ],
    },
  ],
};
