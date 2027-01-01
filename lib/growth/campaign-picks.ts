import type { Campaign } from "./campaigns";

/**
 * Strategist picks: campaigns written by hand for a client and month. They
 * appear first on the Campaigns page for a matching account, ahead of the AI's
 * ideas. January 2027: the three Blizsocials-owned accounts, written to lift
 * sends per reach (reach was 18 to 40 accounts a post in Nov and Dec 2026).
 */
export type StrategistPick = { key: string; month: string; match: RegExp; campaign: Campaign };

const TAGS_BLIZ = ["smallbusinesslagos", "instagramtips", "lagosbusiness"];
const TAGS_STUDIO = ["lagosphotographer", "productphotography", "contentcreation"];
const TAGS_SCHOOL = ["proprietor", "schoolowners", "nigerianschools"];

export const STRATEGIST_PICKS: StrategistPick[] = [
  {
    key: "2027-01-blizsocials-page-rescue",
    month: "2027-01",
    match: /^blizsocials$/i,
    campaign: {
      source: "strategist",
      name: "The January Page Rescue",
      bigIdea:
        "Diana rescues four real small business pages on camera, one a week, for free. Every rescue is posted as a collab with the business, so their followers see Blizsocials too. Anyone can get the free 2 minute audit by commenting RESCUE.",
      whyNow:
        "January is when owners promise themselves this is the year the page works. They are planning, not yet spending, so a free and useful first step wins their attention and their trust before they buy.",
      audience: "Lagos small business owners who post but get no results: salons, food, fashion, beauty, services.",
      freeForClient:
        "Costs ₦0 to anyone. Our cost is time: four short makeover sessions, recorded in the office with a phone or the studio camera.",
      mechanics: [
        "Pin the launch Reel. Comment RESCUE sends the free brand audit link by DM (Automations keyword), and Mercy follows up from there.",
        "Open a Rescue List with Rewards (Waitlist type): owners apply for one of 4 free on camera makeovers. Pick one a week and get written permission to show their page.",
        "Post each rescue as a collab with the business (Schedule, Instagram extras, Collaborators). Their audience sees it, which is free reach we cannot buy.",
        "Every Blizsocials Reel also goes up as a collab with @brandwithgrace_ese: one post, both audiences.",
        "Test two hooks for each launch Reel as trial reels (Trial, share if it does well) before sharing the winner to the profile.",
        "Ask for sends, not likes: end Reels with \"send this to a business owner whose page needs a rescue\".",
        "Stop the required likes and comments from the Engage and Goals community on these posts. Ask members to send only what they would genuinely send to a friend.",
      ],
      tools: [
        { tool: "Automations (comment to DM)", setup: "Keyword RESCUE on the launch Reel and the four rescue Reels. Reply: the free audit link on blizsocials.com and one line from Mercy." },
        { tool: "Rewards, Waitlist", setup: "Title: The January Page Rescue. Copy: 4 business pages get a free makeover on camera this month. Collect name, phone and business. Ends 25 January." },
        { tool: "Schedule, collaborators", setup: "Every Reel: @brandwithgrace_ese. Each rescue Reel: also the rescued business." },
        { tool: "Schedule, trial reels", setup: "Two versions of the 5 January and 9 January Reels with different first lines, both as trials." },
        { tool: "Email and WhatsApp", setup: "One broadcast on 6 January to opted-in contacts: the Rescue List is open." },
      ],
      kpis: [
        { metric: "Sends per 1,000 accounts reached on Reels", target: "From near 0 to 5 or more" },
        { metric: "RESCUE comments", target: "60 across the month" },
        { metric: "Free audits completed", target: "40" },
        { metric: "Rescue List sign-ups", target: "30" },
        { metric: "Strategy Sessions booked through Mercy", target: "8" },
      ],
      weeks: [
        {
          focus: "Launch: name the problem, open the Rescue List",
          posts: [
            { date: "2027-01-05", time: "19:00", pillar: "Page Rescue", format: "Reel", hook: "Your page is not dead. It is leaking, and these are the 3 holes.", caption: "Most small business pages in Lagos do not have a content problem. They have a leak: a bio that says nothing, posts with no reason to send, and DMs answered tomorrow.\n\nThis January I am rescuing 4 pages on camera, for free. Comment RESCUE and I will send you the free 2 minute audit first.", visual: "Diana to camera in the office, three quick screen recordings of anonymised pages with the 3 holes circled. Under 35 seconds.", hashtags: TAGS_BLIZ, cta: "Comment RESCUE", goal: "Comments with RESCUE and sends" },
            { date: "2027-01-07", time: "12:30", pillar: "Checklists", format: "Carousel", hook: "Fix these 7 things before you post again this year.", caption: "Save this and do one a day this week:\n1. A bio that says who you help and how to buy\n2. Highlights for prices, reviews and how to order\n3. One pinned post that answers \"why you\"\n4. A reply to every DM within the hour\n5. Your best seller in your first 3 posts\n6. One clear way to order\n7. A face, yours or your team's\n\nSend this to a business owner who needs it.", visual: "8 slides, Blizsocials yellow and black, one fix per slide, Montserrat headings.", hashtags: TAGS_BLIZ, cta: "Save and send", goal: "Saves and sends" },
            { date: "2027-01-09", time: "11:00", pillar: "Page Rescue", format: "Reel", hook: "I am rescuing 4 business pages this month, for free, on camera.", caption: "Here is how it works: you apply, I pick one page a week, and we fix it together where everyone can learn from it. You get a page that works. Everyone watching gets the lessons.\n\nApply through the link in our bio. Closes 25 January.", visual: "Diana walking through the office, then sitting at a laptop with a page on screen. Show the Rescue List page at the end.", hashtags: TAGS_BLIZ, cta: "Apply through the link in bio", goal: "Rescue List sign-ups" },
          ],
        },
        {
          focus: "Rescue 1, and what the work actually costs",
          posts: [
            { date: "2027-01-12", time: "19:00", pillar: "Page Rescue", format: "Reel", hook: "Rescue 1: this page posts every day and gets nothing. Here is why.", caption: "Rescue 1 of 4, with permission from [business]. Three changes, made live, and what we expect each one to do.\n\nWant the free audit for your own page? Comment RESCUE.", visual: "Screen recording of the real page with Diana's voice over, before and after of the bio and first 3 posts. Post as a collab with the business.", hashtags: TAGS_BLIZ, cta: "Comment RESCUE", goal: "Sends and collab reach" },
            { date: "2027-01-14", time: "12:30", pillar: "Behind the price", format: "Carousel", hook: "What ₦350,000 a month actually pays for.", caption: "People ask why page management costs what it does. Here is Ignition, line by line: 3 platforms, 24 posts and 20 stories a month, DMs and comments answered daily, a 30 day calendar you approve first, Meta ads managed and a report every two weeks.\n\nNo surprises. Full list at blizsocials.com/packages.", visual: "6 slides, each one line item with a simple icon. Last slide: the packages page.", hashtags: TAGS_BLIZ, cta: "Read the full list", goal: "Saves, sends and profile visits" },
            { date: "2027-01-16", time: "11:00", pillar: "Proof", format: "Reel", hook: "9,000 to 16,000 followers in 8 months. This is what we did differently.", caption: "Vinci Hair Clinic Africa grew from 9,000 to 16,000 followers in 8 months, and profit was up 60% by month three across Ghana and Nigeria. The short version of how: [3 things the team did].\n\nComment RESCUE for the free audit on your page.", visual: "Diana to camera with the real growth chart on screen. Use only figures from the case study.", hashtags: TAGS_BLIZ, cta: "Comment RESCUE", goal: "Trust and sends" },
          ],
        },
        {
          focus: "Rescue 2, and something useful for everyone",
          posts: [
            { date: "2027-01-19", time: "19:00", pillar: "Page Rescue", format: "Reel", hook: "Rescue 2: the bio is losing them customers before they scroll.", caption: "Rescue 2 of 4, with permission from [business]. One bio, rewritten live, and the reason each word is there.\n\nSend this to a business owner whose bio says \"welcome to my page\".", visual: "Split screen, old bio and new bio. Collab with the business.", hashtags: TAGS_BLIZ, cta: "Send it to a friend", goal: "Sends" },
            { date: "2027-01-21", time: "12:30", pillar: "Checklists", format: "Carousel", hook: "5 posts any small business can make this week with just a phone.", caption: "No studio, no designer:\n1. Your best seller in 15 seconds\n2. A customer's real question, answered\n3. How you make or pack an order\n4. Your price, said plainly\n5. You, saying why you started\n\nSave it for Monday.", visual: "6 slides with phone frames showing each idea.", hashtags: TAGS_BLIZ, cta: "Save for Monday", goal: "Saves and sends" },
            { date: "2027-01-23", time: "11:00", pillar: "Proof", format: "Reel", hook: "Enquiries doubled for a delivery company starting from zero.", caption: "Ezee Logistics launched from zero with us: a 100% rise in enquiries and a 60% profit increase. The founder's words: \"She has been a game changer for our business.\"\n\nYour page could be next. Comment RESCUE.", visual: "Diana to camera, Ezee's page on screen, the quote as text.", hashtags: TAGS_BLIZ, cta: "Comment RESCUE", goal: "Trust and leads" },
          ],
        },
        {
          focus: "Rescues 3 and 4, then the recap",
          posts: [
            { date: "2027-01-26", time: "19:00", pillar: "Page Rescue", format: "Reel", hook: "Rescue 3: great product, invisible page.", caption: "Rescue 3 of 4, with permission from [business]. What we changed and why the first 3 posts matter most.\n\nComment RESCUE for your free audit.", visual: "Screen recording with Diana's voice. Collab with the business.", hashtags: TAGS_BLIZ, cta: "Comment RESCUE", goal: "Sends and leads" },
            { date: "2027-01-28", time: "12:30", pillar: "Page Rescue", format: "Carousel", hook: "4 pages, 4 rescues, 12 lessons.", caption: "Everything we learnt rescuing 4 Lagos business pages this month, in one place. Save it, and send it to the business owner in your life.", visual: "Before and after for each page, then the 12 lessons.", hashtags: TAGS_BLIZ, cta: "Save and send", goal: "Saves and sends" },
            { date: "2027-01-30", time: "11:00", pillar: "Page Rescue", format: "Reel", hook: "Rescue 4, and what happens next for your page.", caption: "The last rescue of January, with permission from [business]. If you want the same thinking on your page, comment RESCUE and Mercy will send your free audit, then we can talk about the next step.", visual: "Rescue 4 screen recording, end on Diana to camera. Collab with the business.", hashtags: TAGS_BLIZ, cta: "Comment RESCUE", goal: "Strategy Sessions booked" },
          ],
        },
      ],
      pitch:
        "Team brief: January is the Page Rescue. Four free makeovers on camera, one a week, every one a collab. Comment RESCUE brings the free audit and Mercy follows up. We measure sends, RESCUE comments and booked sessions, not likes.",
      watchOut: [
        "Get written permission from each rescued business before showing their page.",
        "Only quote results from our case studies. Fill the [3 things] in the Vinci post from the real account notes.",
        "If a rescued business does not accept the collab invite, post it on our page alone and tag them.",
      ],
      rewards: {
        type: "Waitlist",
        title: "The January Page Rescue",
        copy: "4 small business pages get a free makeover on camera this month. Apply here, and we will pick one page a week and show what we change.",
        days: 21,
        fields: ["Your Instagram handle", "What is not working on your page?"],
        collect: ["name", "phone", "company"],
      },
    },
  },
  {
    key: "2027-01-blizstudio-reshoot",
    month: "2027-01",
    match: /blizstudio/i,
    campaign: {
      source: "strategist",
      name: "The Reshoot Project",
      bigIdea:
        "Small brands send us the phone photo they use to sell. We reshoot four of them in the Bliz Studio, free, and post the phone and studio versions side by side as a collab with each brand. People love before and after, brands share their own glow up, and every post shows what a studio day does.",
      whyNow:
        "January is when brands refresh their pictures for the year and plan their February campaigns. Showing the difference now puts Bliz Studio first in line for Valentine's shoots.",
      audience: "Product businesses in Lagos selling on Instagram: beauty, food, fashion, home and gifts.",
      freeForClient:
        "Costs the brands ₦0. Our cost is one in-house studio session: shoot all four products on the same day to keep it to a single setup.",
      mechanics: [
        "Rewards (Waitlist type): brands apply with their current product photo. Pick 4 and book them into one studio session in week 1.",
        "Each reshoot Reel is a collab with the brand and with @blizsocials, so three audiences see it.",
        "Teach as well as show: a how-to every week that anyone with a window and a phone can use. That is what people send to friends.",
        "Test the first line of each reshoot Reel as two trial reels and share the winner.",
        "Close the month with the UGC creator call so the attention turns into creators and studio enquiries.",
      ],
      tools: [
        { tool: "Rewards, Waitlist", setup: "Title: The Reshoot Project. Copy: send us the photo you sell with, and 4 brands get a free studio reshoot. Collect name, phone and business. Ends 9 January." },
        { tool: "Schedule, collaborators", setup: "Each reshoot Reel: the brand and @blizsocials." },
        { tool: "Schedule, trial reels", setup: "Two versions of each reshoot Reel with different first lines." },
        { tool: "Automations (comment to DM)", setup: "Keyword STUDIO on the reshoot Reels sends the Bliz Studio portfolio and the Studio Day prices." },
      ],
      kpis: [
        { metric: "Sends per 1,000 accounts reached on Reels", target: "5 or more" },
        { metric: "Reshoot applications", target: "25" },
        { metric: "STUDIO comments", target: "40" },
        { metric: "Studio day enquiries", target: "6" },
      ],
      weeks: [
        {
          focus: "Launch: show the gap, open applications",
          posts: [
            { date: "2027-01-05", time: "19:00", pillar: "Before and after", format: "Reel", hook: "Same product. One photo sells, one scrolls past. Guess which is the phone.", caption: "Your product is not the problem. The photo is.\n\nThis month we are reshooting 4 brands' product photos in our studio, for free, and showing you both. Apply through the link in bio. Closes 9 January.", visual: "Split screen reveal of one of our own past product shots against a phone shot of the same item.", hashtags: TAGS_STUDIO, cta: "Apply through the link in bio", goal: "Applications and sends" },
            { date: "2027-01-07", time: "12:30", pillar: "How to", format: "Reel", hook: "3 ways to light your product with just a window.", caption: "No ring light needed:\n1. Side light from a window, never behind\n2. A white sheet of paper as a reflector\n3. Shoot at the time the light is soft\n\nSend this to the friend who sells online.", visual: "Phone on a stand by a window, each tip shown on one product.", hashtags: TAGS_STUDIO, cta: "Send it to a friend", goal: "Sends and saves" },
            { date: "2027-01-09", time: "11:00", pillar: "Behind the lens", format: "Carousel", hook: "Last call: 4 free studio reshoots.", caption: "How it works, what you get and when it happens. Applications close tonight.", visual: "5 slides: how it works, what you get (finished stills for your page), the dates, the link.", hashtags: TAGS_STUDIO, cta: "Apply today", goal: "Applications" },
          ],
        },
        {
          focus: "Reshoot 1, and what a studio day includes",
          posts: [
            { date: "2027-01-12", time: "19:00", pillar: "Before and after", format: "Reel", hook: "Reshoot 1: from kitchen table to campaign shot.", caption: "Reshoot 1 of 4, with [brand]. Their phone photo, then ours, and the 3 changes that made the difference.\n\nComment STUDIO for our portfolio and studio day prices.", visual: "Phone photo, then behind the scenes, then the final still. Collab with the brand and @blizsocials.", hashtags: TAGS_STUDIO, cta: "Comment STUDIO", goal: "Sends and enquiries" },
            { date: "2027-01-14", time: "12:30", pillar: "Inside the studio", format: "Carousel", hook: "What happens on a Bliz Studio day.", caption: "From the brief to the final files. Studio Day Starter is ₦250,000: 5 reels plus stills with the full crew.", visual: "6 slides through one real shoot day, with photos from the session.", hashtags: TAGS_STUDIO, cta: "Comment STUDIO", goal: "Studio enquiries" },
            { date: "2027-01-16", time: "11:00", pillar: "Behind the lens", format: "Reel", hook: "60 seconds inside a product shoot.", caption: "The part nobody sees: setup, test shots, the one change that fixes everything. Sound on.", visual: "Fast behind the scenes edit from the reshoot session with the studio's real sound.", hashtags: TAGS_STUDIO, cta: "Send it to a creator friend", goal: "Watch time and sends" },
          ],
        },
        {
          focus: "Reshoot 2, and a lesson worth saving",
          posts: [
            { date: "2027-01-19", time: "19:00", pillar: "Before and after", format: "Reel", hook: "Reshoot 2: why this product looked cheap on a phone.", caption: "Reshoot 2 of 4, with [brand]. It was never the product.\n\nComment STUDIO for our portfolio and prices.", visual: "Before, behind the scenes, after. Collab with the brand and @blizsocials.", hashtags: TAGS_STUDIO, cta: "Comment STUDIO", goal: "Sends and enquiries" },
            { date: "2027-01-21", time: "12:30", pillar: "How to", format: "Carousel", hook: "5 product shots every brand needs on its page.", caption: "The hero, the detail, the scale, the in use and the group shot. Save this before your next shoot.", visual: "One slide per shot type, using reshoot images.", hashtags: TAGS_STUDIO, cta: "Save it", goal: "Saves and sends" },
            { date: "2027-01-23", time: "11:00", pillar: "How to", format: "Reel", hook: "The phone settings we change before every shoot.", caption: "Turn these on before you take your next product photo. Send it to whoever takes your pictures.", visual: "Screen recording of the phone camera settings with a voice over.", hashtags: TAGS_STUDIO, cta: "Send it", goal: "Sends" },
          ],
        },
        {
          focus: "Reshoots 3 and 4, then the creator call",
          posts: [
            { date: "2027-01-26", time: "19:00", pillar: "Before and after", format: "Reel", hook: "Reshoot 3 and 4: two brands, one afternoon.", caption: "The last two reshoots of the month, with [brand] and [brand].\n\nComment STUDIO for our portfolio and studio day prices.", visual: "Back to back before and afters. Collab with both brands.", hashtags: TAGS_STUDIO, cta: "Comment STUDIO", goal: "Enquiries" },
            { date: "2027-01-28", time: "12:30", pillar: "Before and after", format: "Carousel", hook: "4 brands, 4 glow ups.", caption: "Every before and after from The Reshoot Project in one place. Which one surprised you most?", visual: "Before and after pairs, one per slide.", hashtags: TAGS_STUDIO, cta: "Send it to a brand owner", goal: "Sends" },
            { date: "2027-01-30", time: "11:00", pillar: "Creator call", format: "Reel", hook: "We are looking for creators in Lagos.", caption: "Bliz Studio is building its UGC creator roster for 2027. If you make content people stop for, apply through the link in bio.", visual: "Montage of creators on set in the studio, then the call to apply.", hashtags: TAGS_STUDIO, cta: "Apply through the link in bio", goal: "Creator applications" },
          ],
        },
      ],
      pitch:
        "Team brief: January is The Reshoot Project. Four free product reshoots in one studio session, each posted phone against studio as a collab with the brand. A how-to every week for sends. Measure applications, sends and studio enquiries.",
      watchOut: [
        "Shoot all four reshoots in one in-house session in week 1 to keep the cost to one setup.",
        "Get each brand's permission to post their old photo next to ours.",
        "Swap the creator call link to the UGC sign-up page once it is live.",
      ],
      rewards: {
        type: "Waitlist",
        title: "The Reshoot Project",
        copy: "Send us the product photo you sell with. 4 brands get a free reshoot in the Bliz Studio this month, posted side by side with yours.",
        days: 9,
        fields: ["Your brand's Instagram handle", "Link to the photo you sell with now"],
        collect: ["name", "phone", "company"],
      },
    },
  },
  {
    key: "2027-01-schoolhub-resumption",
    month: "2027-01",
    match: /school\s*hub/i,
    campaign: {
      source: "strategist",
      name: "Resumption Ready",
      bigIdea:
        "Second term is starting, and every proprietor has the same headaches: fees, parents, results and staff. For four weeks Schoolhub becomes the most useful page a proprietor follows, with checklists and copy and paste templates made to be forwarded into proprietor WhatsApp groups. A one question quiz turns that attention into leads.",
      whyNow:
        "Schools resume in early January, and fee collection and parent communication peak in the first weeks of term. Help that arrives this week gets forwarded. The same help in March gets ignored.",
      audience: "Owners and administrators of private nursery, primary and secondary schools in Nigeria.",
      freeForClient: "Costs ₦0. Everything is content and a free quiz page.",
      mechanics: [
        "Rewards (Quiz type): \"What is your biggest second term headache?\" Each answer shows a tip and how Schoolhub helps, and collects name, phone and school.",
        "Every carousel is a template or checklist a proprietor can screenshot and forward. Ask for sends into proprietor groups in the caption.",
        "Test the contrarian angle again. It did 6 times the usual reach on its only 2 posts, so trial it first and share the winner.",
        "Comment keyword TEMPLATE sends the full parent message templates by DM.",
      ],
      tools: [
        { tool: "Rewards, Quiz", setup: "Question: What is your biggest second term headache? Options: fees, parent communication, results and report cards, staff. Each answer gives one tip. Collect name, phone and school." },
        { tool: "Automations (comment to DM)", setup: "Keyword TEMPLATE on the fee message post sends the full template set." },
        { tool: "Schedule, trial reels", setup: "Both contrarian Reels as trials first." },
      ],
      kpis: [
        { metric: "Sends per 1,000 accounts reached", target: "From near 0 to 8 or more" },
        { metric: "Quiz completions", target: "50" },
        { metric: "TEMPLATE comments", target: "40" },
        { metric: "Demo or sign-up conversations", target: "10" },
      ],
      weeks: [
        {
          focus: "Resumption week: be the checklist they forward",
          posts: [
            { date: "2027-01-04", time: "07:30", pillar: "Checklists", format: "Carousel", hook: "Resumption week checklist for proprietors: 8 things to sort before the first bell.", caption: "Fees, timetables, parent messages, staff briefing and the rest, in the order that saves you the most stress. Forward this to your proprietor group.", visual: "9 slides, one task each, clean school colours, easy to screenshot.", hashtags: TAGS_SCHOOL, cta: "Forward to your proprietor group", goal: "Sends" },
            { date: "2027-01-06", time: "19:00", pillar: "Contrarian", format: "Reel", hook: "Stop chasing parents for school fees. Do this instead.", caption: "Chasing makes parents defensive. A clear schedule, a friendly reminder and an easy way to pay works better. Here is the order to do it in.", visual: "A proprietor or presenter to camera in a classroom. Run as a trial reel first.", hashtags: TAGS_SCHOOL, cta: "Send it to a proprietor", goal: "Sends" },
            { date: "2027-01-08", time: "12:30", pillar: "Quiz", format: "Reel", hook: "What is your biggest second term headache? Take the 10 second quiz.", caption: "Fees, parents, results or staff? Pick yours and get one fix you can use this week. Link in bio.", visual: "Four quick text cards, one per headache, then the quiz page on a phone.", hashtags: TAGS_SCHOOL, cta: "Take the quiz", goal: "Quiz completions" },
          ],
        },
        {
          focus: "Fees and parents: give the words away",
          posts: [
            { date: "2027-01-11", time: "07:30", pillar: "Templates", format: "Carousel", hook: "The fee reminder message parents actually respond to. Copy it.", caption: "Three versions: before the deadline, on the day and after. Polite, clear, no shaming. Comment TEMPLATE and we will DM you the full set.", visual: "Each message on its own slide as a WhatsApp bubble, easy to screenshot.", hashtags: TAGS_SCHOOL, cta: "Comment TEMPLATE", goal: "Comments and sends" },
            { date: "2027-01-13", time: "19:00", pillar: "Relatable", format: "Reel", hook: "A proprietor's first week of term, in 30 seconds.", caption: "The 6am calls, the unpaid fees, the missing teacher, the parent at the gate. Tag a proprietor who has lived this.", visual: "Quick cuts acted in a school office, the room's natural sound.", hashtags: TAGS_SCHOOL, cta: "Tag a proprietor", goal: "Watch time and sends" },
            { date: "2027-01-15", time: "12:30", pillar: "Checklists", format: "Carousel", hook: "5 rules for a school parents' WhatsApp group that does not become chaos.", caption: "Admin only announcements, one channel for complaints, set hours and two more. Forward it to your admin.", visual: "6 slides, one rule each.", hashtags: TAGS_SCHOOL, cta: "Forward it", goal: "Sends and saves" },
          ],
        },
        {
          focus: "Results and staff",
          posts: [
            { date: "2027-01-18", time: "19:00", pillar: "Contrarian", format: "Reel", hook: "Your report card might be costing you parents.", caption: "Parents do not read grades. They read whether their child is improving. Here is how to show that on one page.", visual: "A presenter with a before and after report card mock up. Run as a trial reel first.", hashtags: TAGS_SCHOOL, cta: "Send it to your head teacher", goal: "Sends" },
            { date: "2027-01-20", time: "12:30", pillar: "How to", format: "Carousel", hook: "How to brief your teachers on day one of term in 15 minutes.", caption: "The agenda, the 3 things to repeat and the one thing to never skip. Save it for next term too.", visual: "5 slides with the agenda as a simple list.", hashtags: TAGS_SCHOOL, cta: "Save it", goal: "Saves" },
            { date: "2027-01-22", time: "07:30", pillar: "Quiz", format: "Story", hook: "Fees, parents, results or staff?", caption: "Which one is costing you the most sleep this term? Take the quiz, link in bio.", visual: "Story poll sticker, then a link sticker to the quiz.", hashtags: [], cta: "Take the quiz", goal: "Quiz completions" },
          ],
        },
        {
          focus: "Plan the term, then invite the conversation",
          posts: [
            { date: "2027-01-25", time: "07:30", pillar: "Checklists", format: "Carousel", hook: "Second term at a glance: your 12 week plan.", caption: "Week by week: fees, mid term, tests, parent meetings and results. Save it and print it for the staff room.", visual: "One slide per few weeks, a calm calendar layout.", hashtags: TAGS_SCHOOL, cta: "Save and print", goal: "Saves and sends" },
            { date: "2027-01-27", time: "19:00", pillar: "Proof", format: "Reel", hook: "What proprietors told us their biggest headache is.", caption: "We asked proprietors this month. Here is what they said, and one fix for each.", visual: "Use the real quiz results from Rewards only. If there are too few answers, swap this for another how-to.", hashtags: TAGS_SCHOOL, cta: "Take the quiz", goal: "Trust and quiz completions" },
            { date: "2027-01-29", time: "12:30", pillar: "Conversation", format: "Reel", hook: "If running your school feels like running three businesses, this is for you.", caption: "Schoolhub brings fees, parents and results into one place. Send us a DM with the word DEMO and we will show you how it works for a school like yours.", visual: "Presenter to camera, then a short screen recording of Schoolhub.", hashtags: TAGS_SCHOOL, cta: "DM the word DEMO", goal: "Demo conversations" },
          ],
        },
      ],
      pitch:
        "Team brief: January is Resumption Ready. Be the page proprietors forward: checklists and templates for fees, parents, results and staff, a one question quiz for leads, and two contrarian trial reels. Measure sends, quiz completions and demo chats.",
      watchOut: [
        "I have assumed Schoolhub sells a school management product to proprietors. If that is wrong, update the brand voice in Content plans and adjust the last post.",
        "The 27 January post must use real quiz answers only.",
        "Check the actual Lagos resumption date and move week 1 if schools start later.",
      ],
      rewards: {
        type: "Quiz",
        title: "Your second term headache",
        copy: "One question, 10 seconds. Pick your biggest second term headache and get one fix you can use this week.",
        days: 31,
        question: "What is your biggest second term headache?",
        options: ["Collecting school fees", "Talking to parents", "Results and report cards", "Managing staff"],
        answers: [
          "Send a clear fee schedule in week one, then a friendly reminder before each deadline. Parents pay faster when they know exactly what is due and when.",
          "Use one announcements channel that only the school posts in, and set reply hours. Fewer threads, fewer misunderstandings.",
          "Show each child's progress, not just grades. Parents trust a report that says what improved and what comes next.",
          "Brief your teachers in 15 minutes on day one: the term's dates, the three priorities and who to call when something goes wrong.",
        ],
        collect: ["name", "phone", "company"],
      },
    },
  },
];

/** Strategist picks written for this account and month. */
export const picksFor = (acc: { username: string; name: string | null }, month: string) => STRATEGIST_PICKS.filter((p) => p.month === month && (p.match.test(acc.username) || (acc.name ? p.match.test(acc.name) : false)));
