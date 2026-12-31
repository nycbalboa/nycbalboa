// Example sheet contents for previewing /classes without Google credentials.
// Used only when CLASSES_SAMPLE_DATA=true (e.g. in .dev.vars). Dates are relative
// to today: a Balboa 2 series is running now, and a Balboa 1 starts after it.

const DAY = 86_400_000;
const serial = (date) => (Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - Date.UTC(1899, 11, 30)) / DAY;

export function sampleSheet(now = new Date()) {
  const settings = [
    ['Balboa 1 or 2, Student, in advance', 60, 'price_series_advance_student'],
    ['Balboa 1 or 2, Regular, in advance', 90, 'price_series_advance_regular'],
    ['Balboa 1 or 2, Student, at the door', 90, 'price_series_door_student'],
    ['Balboa 1 or 2, Regular, at the door', 120, 'price_series_door_regular'],
    ['1 + 2 bundle, Student (advance only)', 100, 'price_bundle_student'],
    ['1 + 2 bundle, Regular (advance only)', 150, 'price_bundle_regular'],
    ['Drop-in, Student', 15, 'price_dropin_student'],
    ['Drop-in, Regular', 20, 'price_dropin_regular'],
    ['Classes per series', 6, 'series_weeks'],
    ['Cap per role (leads and follows each)', 12, 'default_cap'],
    ['', '7:00 PM', 'class_start'],
    ['', '8:00 PM', 'class_end'],
    ['', 1, 'advance_cutoff_hours'],
    ['', 2, 'last_registration_week'],
    ['', 'New Yorker Hotel, 481 8th Ave (34th St and 8th Ave), basement studio', 'venue'],
  ];

  // This week's Wednesday (or last week's, before Wednesday).
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const thisWednesday = new Date(today.getTime() - ((today.getUTCDay() - 3 + 7) % 7) * DAY);
  const wednesday = (weeksFromNow) => new Date(thisWednesday.getTime() + weeksFromNow * 7 * DAY);

  // Balboa 2 started two weeks ago; the next Balboa 1 starts after it ends,
  // with one skipped week in the middle; then another Balboa 2 and Balboa 1.
  const series = [
    [serial(wednesday(-2)), 2, 'Open', '', '', '', ''],
    [serial(wednesday(4)), 1, 'Open', '', '', `${wednesday(6).getUTCMonth() + 1}/${wednesday(6).getUTCDate()}/${wednesday(6).getUTCFullYear()}`, 'Sample skip'],
    [serial(wednesday(11)), 2, 'Open', '', '', '', ''],
    [serial(wednesday(18)), 1, 'Open', '', '', '', ''],
  ];

  const pairs = [
    ['Shawn Hershey', 'Jennifer Barnett'],
    ['Michael', 'Natasha Shevchenko'],
    ['Sara Sofia Rentas', 'Shawn Hershey'],
  ];
  const weeks = [];
  for (let w = -2; w < 11; w++) {
    const [t1, t2] = w < 8 ? pairs[(w + 3) % pairs.length] : ['', ''];
    // The next Balboa 1's first class is at another studio that week.
    weeks.push([serial(wednesday(w)), '', '', t1, t2, false, '', w === 4 ? 'Ripley-Grier Studios, 305 West 38th St, #206 (photo ID required)' : '']);
  }

  const registrations = [];
  const add = (start, role, count, type = 'Series') => {
    for (let n = 0; n < count; n++) {
      registrations.push(['', start, role, 'Regular', 'Advance', 'Stripe', 90, 'Sample', '', '', 'test', 'Paid', '', '', '', '', type]);
    }
  };
  add(series[0][0], 'Lead', 10);
  add(series[0][0], 'Follow', 12);
  add(series[1][0], 'Lead', 3);
  add(series[1][0], 'Follow', 5);
  add(series[1][0], 'Lead', 2, 'Bundle');
  add(series[2][0], 'Lead', 2, 'Bundle');

  const teachers = [
    ['Shawn Hershey', 'shawn-hershey'],
    ['Jennifer Barnett', 'jennifer-barnett'],
    ['Natasha Shevchenko', 'natasha-shevchenko'],
    ['Sara Sofia Rentas', 'sara-sofia-rentas'],
    ['Michael', 'michael'],
  ];

  // Jen is writing the real curriculum; these stay "Topic TBD" until then.
  const curriculum = [1, 2].flatMap((level) => [1, 2, 3, 4, 5, 6].map((week) => [level, week, '[Topic TBD]', '']));

  return [settings, series, weeks, teachers, registrations, curriculum];
}
