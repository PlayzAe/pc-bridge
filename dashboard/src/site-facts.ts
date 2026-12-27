// What each free AI website can do with PC Bridge, shown on its page in the dashboard.
// Only what was seen in a real test, with the date. A free-plan limit goes here only once it is
// read on the site's own help pages; until then it says so. Update this when you test again.
export type SiteFacts = { tested: string; pictures: string; limits: string };

const UNCHECKED = "Not checked yet on the site's own help pages.";

export const SITE_FACTS: Record<string, SiteFacts> = {
  "web-chatgpt": {
    tested: "Works (Dec 26): switched on, ran PowerShell, read a screenshot.",
    pictures: "Yes, until the free picture limit. Then this chat goes on with text and the AI says so.",
    limits: "OpenAI's help page: everyday text is unlimited on the free plan; uploads have their own limit, not published. When you reach it, ChatGPT shows when you can try again.",
  },
  "web-deepseek": {
    tested: "Works (Dec 26): switched on, read a screenshot. A later try stopped at DeepSeek's own human check.",
    pictures: "Yes, on the model it picked on Dec 26.",
    limits: UNCHECKED,
  },
  "web-arena": {
    tested: "Works (Dec 26): switched on, ran PowerShell, read a screenshot.",
    pictures: "Yes.",
    limits: UNCHECKED,
  },
  "web-gemini": {
    tested: "Works (Dec 26): switched on with a click on the welcome screen, ran PowerShell, read a screenshot. Use Everyday help (Helium); Deeper analysis (Neon) did not answer.",
    pictures: "Yes. It reads big text well; small text like tab names can come out wrong.",
    limits: "Google's help page: no fixed numbers for the free plan. Limits refresh every 5 hours up to a weekly limit, and Gemini says when yours refreshes.",
  },
  "web-grok": {
    tested: "Works (Dec 26): switched on, ran PowerShell, read a screenshot.",
    pictures: "Yes.",
    limits: "Grok's FAQ: no numbers for the free plan. Files up to 150 MB each.",
  },
  "web-perplexity": {
    tested: "Worked earlier on Dec 26, then stopped after two prompts. Likely its free Pro Search limit (not confirmed).",
    pictures: "Not tested yet.",
    limits: "Perplexity's help page: about unlimited basic searches, 3 Pro Searches a day, file uploads limited (25 MB a file, a weekly amount that isn't published), no image making.",
  },
  "web-qwen": {
    tested: "Runs commands (Dec 26).",
    pictures: "Not working yet: PC Bridge keeps the screenshot command away from Qwen even on a model that sees pictures. Being fixed.",
    limits: UNCHECKED,
  },
  "web-glm": {
    tested: "Runs commands without signing in (Dec 26).",
    pictures: "Only when signed in to Z.ai. Signed out, the AI uses the text view of the screen instead.",
    limits: UNCHECKED,
  },
  "web-kimi": {
    tested: "Needs you to sign in to Kimi first (Dec 26).",
    pictures: "Not tested.",
    limits: UNCHECKED,
  },
  "web-meta": {
    tested: "Needs a Meta account first (Dec 26).",
    pictures: "Not tested.",
    limits: UNCHECKED,
  },
  "web-aistudio": {
    tested: "Works: you ran commands on it yourself on Dec 26 (it blocked prompts earlier that day).",
    pictures: "Not tested.",
    limits: UNCHECKED,
  },
};

export const NOT_TESTED: SiteFacts = { tested: "Not tested yet.", pictures: "Not tested yet.", limits: UNCHECKED };
