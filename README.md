# Kindling Thoughts

Talk a brain dump. Kindling pulls out the themes and ideas you kept circling. Then you write the piece yourself, in your own words, and each idea ticks off as you cover it.

- **Spill**: press the mic (Chrome or Safari) or type. Themes, named one level up from what you said, stack top to bottom with the specific ideas under them.
- **Write**: draft in your own words. Write about an idea or theme and it's underlined, ticked off and linked back to the list.

Static page plus one Vercel function (`api/extract.js`) that calls Claude. Run locally with `vercel dev --listen 5190`; it uses `ANTHROPIC_API_KEY` or your `ant auth login` sign-in. Notes are saved in the browser's local storage.
