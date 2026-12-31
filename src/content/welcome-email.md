<!--
  The welcome email students get after they register (online, or at the door
  if the organizer typed their email). Stripe sends the receipt separately.

  Edit the words freely. Words in {{double braces}} are filled in for each
  student; keep them as they are:
    {{first_name}}  their first name ("there" if we don't know it)
    {{class}}       "Beginner Balboa 1", or "Beginner Balboa 1 + 2" for the bundle
    {{role}}        lead or follow
    {{time}}        the class time from the Settings tab, like 7–8pm
    {{schedule}}    the class dates (both series for the bundle)
    {{venue}}       the venue from the Settings tab of the classes sheet
    {{moved}}       a line for each class at a different studio (from the Weeks tab)
    {{remaining}}   " (all remaining weeks)" while a class at a different studio is ahead, else nothing
    {{student}}     a line about bringing a student ID (only for Student rate)
    {{receipt}}     a line saying Stripe sends the receipt (only for online payments)
  The subject line is in src/lib/classes/welcome-email.js.
-->

Hi {{first_name}},

Welcome to {{class}}! You're registered as a **{{role}}**. We can't wait to dance with you.

**When:** Wednesdays, {{time}}.

{{schedule}}

{{moved}}

**Where{{remaining}}:** {{venue}}. [This short video](https://www.youtube.com/shorts/klBgAfA0-Z4) shows how to find the studio: it's in the hotel's basement, just left of the fitness studio.

**Stay for practice:** Wednesday Practice is right after class, 8–10pm in the same studio. It's the best place to try out what you just learned.

**What to wear:** Comfortable clothes and shoes that slide a little on a wood floor. No special dance shoes needed. Bring water.

**No partner needed:** we rotate partners during class.

{{student}}

When you registered, you agreed to our class waiver. You can read it again any time at [nycbalboa.com/waiver](https://nycbalboa.com/waiver).

Questions? Just reply to this email, or write to us at hello@nycbalboa.com. {{receipt}}

See you on the floor,\
NYC Balboa
