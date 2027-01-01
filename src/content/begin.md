<!-- The flow chart: three stages (flow-stage), each a label and its cards. Keep every card to
     a title, a line or two and one link. The little pictures, and the footprints that walk
     from card to card, are in src/pages/begin.astro. -->
<header class="begin-intro">
  <h1>Begin Your Journey</h1>
  <p class="begin-lede">No partner or experience needed.</p>
  <p class="begin-skip"><a href="#more">Already know the basics? Skip ahead <span aria-hidden="true">↓</span></a></p>
</header>

<section class="flow-stage">
  <h2 class="flow-label">Pick your first step</h2>
  <div class="flow-cards flow-cards--two">
    <article class="flow-card">
      <svg class="flow-icon flow-icon--record" viewBox="0 0 48 48" aria-hidden="true"><use href="#icon-record"></use></svg>
      <h3>Six-week series</h3>
      <p>Wednesdays 7–8pm</p>
      <p>New Yorker Hotel</p>
      <p class="flow-alert" data-from="2027-01-06T22:00" data-then=""><strong>January 6 only: Ripley-Grier Studios, 305 West 38th St, #206. Bring a photo ID.</strong></p>
      <a class="flow-link" href="/classes">See dates <span aria-hidden="true">→</span></a>
    </article>
    <article class="flow-card">
      <svg class="flow-icon flow-icon--cymbal" viewBox="0 0 48 48" aria-hidden="true"><use href="#icon-cymbal"></use></svg>
      <h3>Weekend crash course</h3>
      <p>Usually Sat + Sun, 2 hours a day</p>
      <p>About once a month</p>
      <p>You Should Be Dancing Studios</p>
      <a class="flow-link" href="https://www.youshouldbedancing.nyc/" target="_blank" rel="noopener">See schedule <span aria-hidden="true">→</span></a>
    </article>
  </div>
</section>

<section class="flow-stage flow-stage--one">
  <h2 class="flow-label">Then come dance with us</h2>
  <div class="flow-cards">
    <article class="flow-card">
      <svg class="flow-icon flow-icon--metronome" viewBox="0 0 48 48" aria-hidden="true"><use href="#icon-metronome"></use></svg>
      <h3>Wednesday Practice</h3>
      <p>Every Wednesday 8–10pm, right after class</p>
      <a class="flow-link" href="/weekly-practice">Times and directions <span aria-hidden="true">→</span></a>
    </article>
  </div>
</section>

<section class="flow-stage" id="more">
  <h2 class="flow-label">Ready for more?</h2>
  <div class="flow-cards flow-cards--three">
    <article class="flow-card">
      <svg class="flow-icon flow-icon--notes" viewBox="0 0 48 48" aria-hidden="true"><use href="#icon-notes"></use></svg>
      <h3>Balboa 2</h3>
      <p>Six more weeks, after Balboa 1</p>
      <a class="flow-link" href="/classes">See dates <span aria-hidden="true">→</span></a>
    </article>
    <article class="flow-card">
      <svg class="flow-icon flow-icon--star" viewBox="0 0 48 48" aria-hidden="true"><use href="#icon-star"></use></svg>
      <h3>Workshops</h3>
      <p>Intermediate and advanced</p>
      <a class="flow-link" href="/calendar">See the Calendar <span aria-hidden="true">→</span></a>
    </article>
    <article class="flow-card">
      <svg class="flow-icon flow-icon--bowtie" viewBox="0 0 48 48" aria-hidden="true"><use href="#icon-bowtie"></use></svg>
      <h3>Private lessons</h3>
      <p>One-on-one, at your own pace</p>
      <a class="flow-link" href="/learn">Meet NYC teachers <span aria-hidden="true">→</span></a>
    </article>
  </div>
</section>
