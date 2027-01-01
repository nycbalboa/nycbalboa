// Every teacher's profile, in one place. Rendered as the same card on
// /teachers ("Meet the teachers" for the beginner classes) and on /learn
// (Private Lessons), by src/components/TeacherCard.astro.
//
//   id        anchor: /teachers#id and /learn#id. Keep it the same: the Teachers
//             tab of the classes sheet links class listings to /teachers#id.
//   details   the card's own lines (contact, favorite song, fun fact…), as HTML.
//   website   the teacher's own site (the card's "Website" button), if they have one.
//   bio       the teacher's bio page (the card's "Bio" button).
//   videos    YouTube video IDs (the part after watch?v=) and a title for each;
//             start (optional) begins that many seconds in.
//   classes   shown on /teachers.   privates   shown on /learn.
//   Both pages shuffle the cards on every visit (src/components/TeacherCards.astro).

export default [
  {
    id: "bobby-white",
    name: "Bobby White",
    url: "https://www.youshouldbedancing.nyc/bobby-white",
    photo: "/images/bobby-white.jpg",
    alt: "Bobby White in a pinstripe suit with a white flower boutonniere",
    details: [
      "<p class=\"instructor-card__contact\"><a href=\"mailto:Robertwhiteiii@gmail.com\">Robertwhiteiii@gmail.com</a><br /><span class=\"instructor-card__contact-note\">He is also happy to connect on Facebook Messenger. If he misses your message, please follow up in a few days.</span></p>",
      "<p><strong>Favorite Balboa song</strong><br /><em>“Rockin’ ’N’ Rhythm” (Live at Newport)</em> by Duke Ellington</p>",
      "<p><strong>Fun fact</strong><br />Bobby can teach you how to tie a bow tie—and how to get your hair flopping just right.</p>",
      "<p><strong>Also teaches</strong><br />Bal-Swing, Pure Balboa, lifts and air steps, competition prep, partnership coaching, and dance history.</p>",
    ],
    website: "https://swungover.wordpress.com/",
    bio: { url: "https://www.youshouldbedancing.nyc/bobby-white" },
    videos: [
      { id: "EKKeCdVfgw0", title: "CalBal Classic 2024, Invitational Mixed Couples: Jennifer and Bobby White" },
      { id: "DY8GLTgBJxY", title: "CalBal Classic 2018, Invitational Mixed Couples: Bobby and Shani" },
    ],
    classes: false,
    privates: true,
  },
  {
    id: "chad-mills",
    name: "Chad Mills",
    url: null,
    photo: "/images/chad-mills.jpg",
    alt: "Portrait of Chad Mills",
    details: [
      "<p><strong>Favorite Balboa song</strong><br /><em>“I Got Rhythm”</em> by the Jo Jones Trio</p>",
      "<p><strong>Tagline</strong><br /><em>’Tain’t what you do</em></p>",
    ],
    videos: [
      { id: "uwOxMXbwkPY", start: 319, title: "Hot Rhythm Holiday 2020, Advanced Balboa Mix and Match finals" },
    ],
    classes: false,
    privates: true,
  },
  {
    id: "jennifer-barnett",
    name: "Jennifer Barnett",
    url: "https://rockininrhythm.com/",
    photo: "/images/jennifer-barnett.jpg",
    alt: "Jennifer Barnett smiling at a dance event",
    details: [
      "<p class=\"instructor-card__contact\"><a href=\"mailto:Mrs.Jen.Barnett@gmail.com\">Mrs.Jen.Barnett@gmail.com</a><br /><span class=\"instructor-card__contact-note\">Email and Facebook Messenger are equally good ways to reach Jennifer.</span></p>",
      "<p><strong>Her approach</strong><br /><em>Blending clear, practical advice with the creativity and improvisational spirit that make Balboa so enjoyable.</em></p>",
      "<p><strong>Favorite Balboa song</strong><br /><em>“Get Me to the Church on Time”</em> by Frank Sinatra</p>",
    ],
    website: "https://rockininrhythm.com/",
    bio: { url: "https://rockininrhythm.com/about/" },
    videos: [
      { id: "EKKeCdVfgw0", title: "CalBal Classic 2024, Invitational Mixed Couples: Jennifer and Bobby White" },
      { id: "dh5vg9_80kU", title: "Hot Rhythm Holiday 2025, Invitational Balboa Mix and Match: Jen and Matt" },
    ],
    classes: true,
    privates: true,
  },
  {
    id: "jonathan-ng",
    name: "Jonathan Ng",
    url: "https://jonathanngmusic.com/",
    photo: "/images/jonathan-ng.jpg",
    alt: "Jonathan Ng dancing in a ballroom, in a cream knit shirt and dark trousers",
    details: [
      "<p class=\"instructor-card__contact\"><a href=\"https://www.instagram.com/jonathanngmusic/\">@jonathanngmusic on Instagram</a></p>",
      "<p><strong>Favorite Balboa song</strong><br /><em>“Carioca”</em></p>",
      "<p><strong>Tagline</strong><br /><em>Great ideas are born out of a combination of great technique and the willingness to explore beyond it.</em></p>",
    ],
    website: "https://jonathanngmusic.com/",
    bio: { url: "https://jonathanngmusic.com/about.html" },
    videos: [
      { id: "suqdeUclGCY", title: "CalBal Classic 2026, The Wildcard Classic: Sara-Sofia and Jonathan" },
      { id: "HC0BaPh3nAg", title: "CalBal Classic 2025, Open Mixed Couples finals: Alice and Jonathan" },
    ],
    classes: false,
    privates: true,
  },
  {
    id: "michael",
    name: "Michael Tan",
    url: null,
    photo: "/images/michael-tan.jpg",
    alt: "Michael Tan smiling at a dance, in a light blue knit shirt",
    details: [
      "<p class=\"instructor-card__contact\"><a href=\"https://www.instagram.com/michaeltangelo/\">@michaeltangelo on Instagram</a></p>",
      "<p><strong>Favorite Balboa song</strong><br /><em>“Flight of the Foo Birds”</em> by Count Basie</p>",
      "<p><strong>Tagline</strong><br /><em>Balboa is easier than you think, until you overthink. Enjoy the journey.</em></p>",
    ],
    bio: { url: "/teachers/natasha-and-michael" },
    videos: [
      { id: "RFc0mMBbrq4", title: "CalBal Classic 2025, The Open Classic: Natasha and Michael" },
      { id: "V9-1FuPzJR8", title: "SBW 2025 Advanced Strictly final: Michael Tan and Natasha Shevchenko" },
    ],
    classes: true,
    privates: true,
  },
  {
    id: "natasha-shevchenko",
    name: "Natasha Shevchenko",
    url: "https://www.instagram.com/natashasrhythm",
    photo: "/images/natasha-shevchenko.png",
    alt: "Portrait of Natasha Shevchenko",
    details: [
      "<p class=\"instructor-card__contact\"><a href=\"mailto:natashasrhythmbusiness@gmail.com\">natashasrhythmbusiness@gmail.com</a></p>",
      "<p><strong>Favorite Balboa song</strong><br /><em>“White Heat”</em> by Jimmie Lunceford</p>",
      "<p><strong>Fun fact</strong><br />After social dancing, food is the best food.</p>",
    ],
    bio: { url: "https://natashasrhythm.carrd.co/" },
    videos: [
      { id: "f4LDpuM6vMg", title: "CalBal Classic 2025, Open Mixed Couples finals: Natasha and Dee" },
      { id: "RFc0mMBbrq4", title: "CalBal Classic 2025, The Open Classic: Natasha and Michael" },
    ],
    classes: true,
    privates: true,
  },
  {
    id: "sara-sofia-rentas",
    name: "Sara Sofia Rentas",
    url: "https://www.youshouldbedancing.nyc/sara-rentas",
    photo: "/images/sara-sofia.jpg",
    alt: "Sara Sofia Rentas dancing Balboa with a partner",
    details: [
      "<p class=\"instructor-card__contact\"><a href=\"https://www.instagram.com/sararentas/\">@sararentas on Instagram</a><br /><a href=\"mailto:sarasofiarentas@gmail.com\">sarasofiarentas@gmail.com</a></p>",
      "<p><strong>Favorite current Balboa song</strong><br /><em>“Gone With What Wind”</em></p>",
      "<p><strong>Tagline</strong><br /><em>Keep it casual 😉</em></p>",
    ],
    bio: { url: "https://www.youshouldbedancing.nyc/sara-rentas" },
    videos: [
      { id: "Wt1xfVjVw1I", title: "CalBal Classic 2025, Advanced Mixed Couples finals: Sara-Sofia and Youngbo" },
      { id: "YXON7OI2V5Y", title: "Hot Rhythm Holiday 2023, Advanced Balboa Mix and Match: Sara-Sofia and Travis" },
    ],
    classes: true,
    privates: true,
  },
  {
    id: "shawn-hershey",
    name: "Shawn Hershey",
    url: "https://shawnhershey.com/",
    photo: "/images/shawn-hershey.jpg",
    alt: "Portrait of Shawn Hershey",
    details: [
      "<p class=\"instructor-card__contact\"><a href=\"mailto:shershey@gmail.com\">shershey@gmail.com</a></p>",
      "<p><strong>Favorite Balboa song</strong><br /><a href=\"https://open.spotify.com/track/5kIzRLpwvnvxEOy23T87An?si=770f16bd566c42e5\"><em>“Roll ’em Pete”</em></a></p>",
      "<p><strong>His approach</strong><br /><em>“I love helping people of all levels learn to dance.”</em></p>",
    ],
    website: "https://shawnhershey.com/",
    bio: { url: "https://shawnhershey.com/bio" },
    videos: [
      { id: "ouRiBgvzBeI", title: "1st place, Cal Bal 2026 Open Mix and Match: Shawn and Hannah Manning" },
      { id: "K1UwFi6Lnq4", title: "Teacher demo, Policoro in Swing 2026: Shawn and Natalia Eristavi" },
    ],
    classes: true,
    privates: true,
  },
  {
    id: "yurina-shin",
    name: "Yurina Shin",
    url: "https://balboa.yurinas.com/",
    photo: "/images/yurina-shin.jpg",
    alt: "Yurina Shin smiling on a rooftop, with the city behind",
    details: [
      "<p class=\"instructor-card__contact\"><a href=\"mailto:yurinas@gmail.com\">yurinas@gmail.com</a><br /><span class=\"instructor-card__contact-note\">You can also reach Yurina on <a href=\"https://m.me/yurinas\">Facebook Messenger</a>.</span></p>",
      "<p><strong>Favorite Balboa song</strong><br /><em>“Rigamarole”</em></p>",
      "<p><strong>Tagline</strong><br /><em>Feel the music, tune into your body, and let yourself play.</em></p>",
    ],
    website: "https://balboa.yurinas.com/",
    videos: [
      { id: "0va2mWJ8NtQ", title: "Great Lakes Balboa Escape 2026, Advanced Shuffle finals: Yurina and Micah" },
      { id: "_IvNovUzN0w", title: "NYC Bal Week 2026, competition footage: Yurina Shin" },
    ],
    classes: true,
    privates: true,
  },
];
