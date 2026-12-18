import type { Block } from "./email-render";

/**
 * Ready-made emails staff can start from. Every template is written to work for any
 * client: swap the words in [square brackets], keep {{first_name}} so each person is
 * greeted by name, and point the button at the client's real page.
 */
export type EmailTemplate = { id: string; name: string; use: string; subject: string; preheader: string; blocks: Block[] };

export const EMAIL_TEMPLATES: EmailTemplate[] = [
  {
    id: "welcome", name: "Welcome a new contact", use: "Send right after someone joins a list, a waitlist or a campaign.",
    subject: "Welcome, {{first_name}}. Here is what happens next",
    preheader: "A quick hello and the one thing to do first.",
    blocks: [
      { type: "heading", text: "Welcome, {{first_name}}" },
      { type: "text", text: "Thank you for joining [Brand]. We are glad you are here.\n\nOver the next few weeks we will send you [what they will get: tips, early offers, news], never more than [once a week]." },
      { type: "text", text: "**Start here:** [the one thing you want them to do first, in one sentence]." },
      { type: "button", label: "[Take the first step]", url: "https://[client-website]" },
      { type: "divider" },
      { type: "text", text: "Questions? Just reply to this email. A real person on our team reads every message." },
    ],
  },
  {
    id: "offer", name: "Limited-time offer", use: "Promote a discount, bundle or seasonal deal with a clear deadline.",
    subject: "{{first_name}}, [20% off] ends [Sunday]",
    preheader: "Your offer is waiting. Here is how to use it.",
    blocks: [
      { type: "heading", text: "[20% off] everything until [Sunday]" },
      { type: "text", text: "Hi {{first_name}},\n\nFor the next [3 days], you get **[20% off]** [what the offer covers]. It is our way of saying thank you for being part of [Brand]." },
      { type: "text", text: "**How to claim:** use the code **[CODE]** at checkout, or show this email at [our store address]." },
      { type: "button", label: "Claim my offer", url: "https://[client-website]" },
      { type: "spacer" },
      { type: "text", text: "The offer ends at [11:59pm on Sunday] and cannot be combined with other discounts." },
    ],
  },
  {
    id: "event", name: "Event invitation", use: "Invite people to a launch, awards night, open day or webinar.",
    subject: "You are invited: [Event name] on [date]",
    preheader: "Save your seat. Spaces are limited.",
    blocks: [
      { type: "heading", text: "You are invited to [Event name]" },
      { type: "text", text: "Hi {{first_name}},\n\nJoin us for [one line on what the event is and why it matters]." },
      { type: "text", text: "**When:** [Friday 25 June, 6pm]\n**Where:** [Venue, area, city]\n**Dress code:** [optional]" },
      { type: "button", label: "Reserve my seat", url: "https://[booking-link]" },
      { type: "divider" },
      { type: "text", text: "Can't make it? Reply and tell us, and we will send you the highlights afterwards." },
    ],
  },
  {
    id: "reminder", name: "Event reminder", use: "Send 1 to 2 days before an event to reduce no-shows.",
    subject: "See you [tomorrow], {{first_name}}",
    preheader: "Everything you need for [Event name] in one place.",
    blocks: [
      { type: "heading", text: "[Event name] is [tomorrow]" },
      { type: "text", text: "Hi {{first_name}}, we are looking forward to seeing you.\n\n**Time:** [6pm, doors open 5:30pm]\n**Place:** [Venue and full address]\n**Bring:** [your ticket on your phone / ID]" },
      { type: "button", label: "Get directions", url: "https://maps.google.com/?q=[venue]" },
      { type: "text", text: "Running late or need help on the day? Message us on WhatsApp: [number]." },
    ],
  },
  {
    id: "newsletter", name: "Monthly newsletter", use: "Share news, tips and one clear call to action each month.",
    subject: "[Month] at [Brand]: [the biggest news in a few words]",
    preheader: "Three things worth your two minutes this month.",
    blocks: [
      { type: "heading", text: "What's new this [month]" },
      { type: "text", text: "Hi {{first_name}}, here is what happened at [Brand] and what's coming next." },
      { type: "text", text: "**1. [Headline one]**\n[Two sentences on it.]" },
      { type: "text", text: "**2. [Headline two]**\n[Two sentences on it.]" },
      { type: "text", text: "**3. Tip of the month**\n[One useful tip your customers can use today.]" },
      { type: "button", label: "[Read more / Shop now]", url: "https://[client-website]" },
    ],
  },
  {
    id: "launch", name: "New product or service launch", use: "Announce something new and get the first orders or sign-ups.",
    subject: "It's here: [Product name]",
    preheader: "[One line on what it does for them].",
    blocks: [
      { type: "heading", text: "Meet [Product name]" },
      { type: "text", text: "Hi {{first_name}},\n\n[Product name] helps you [main benefit in plain words]. We built it because [the problem customers told us about]." },
      { type: "text", text: "**Why you'll like it:**\n• [Benefit one]\n• [Benefit two]\n• [Benefit three]" },
      { type: "button", label: "See [Product name]", url: "https://[client-website]" },
      { type: "text", text: "Early customers get [launch bonus] until [date]." },
    ],
  },
  {
    id: "followup", name: "Follow up a lead", use: "For people who enquired or entered a campaign but have not bought yet.",
    subject: "Still thinking about it, {{first_name}}?",
    preheader: "Happy to answer any question before you decide.",
    blocks: [
      { type: "text", text: "Hi {{first_name}},\n\nYou asked about [service or product] recently, and I wanted to check in personally." },
      { type: "text", text: "Most people ask us about [common question]. The short answer: [clear answer]." },
      { type: "text", text: "If it helps, I can [book a quick call / send prices / hold a slot for you this week]." },
      { type: "button", label: "Reply on WhatsApp", url: "https://wa.me/[number]" },
      { type: "text", text: "[Name]\n[Role], [Brand]" },
    ],
  },
  {
    id: "winback", name: "Win back past customers", use: "Bring back customers who have not bought in a while.",
    subject: "We miss you, {{first_name}}. Here's a little something",
    preheader: "A thank-you gift for coming back.",
    blocks: [
      { type: "heading", text: "It's been a while, {{first_name}}" },
      { type: "text", text: "We have added [what's new since they last bought], and we would love to have you back." },
      { type: "text", text: "Here is **[15% off / a free gift]** on your next order, valid until [date]. Use code **[CODE]**." },
      { type: "button", label: "Come back and save", url: "https://[client-website]" },
    ],
  },
  {
    id: "reward", name: "Reward winner", use: "Congratulate someone who won in a Rewards campaign and tell them how to claim.",
    subject: "Congratulations {{first_name}}, you won [prize]",
    preheader: "Here is how to claim your reward.",
    blocks: [
      { type: "heading", text: "You won [prize]!" },
      { type: "text", text: "Congratulations, {{first_name}}. Your claim code is **[CODE]**." },
      { type: "text", text: "**How to claim:** [show the code in store / send it to us on WhatsApp / use it at checkout] before [expiry date]." },
      { type: "button", label: "Claim on WhatsApp", url: "https://wa.me/[number]" },
      { type: "text", text: "Know someone who would love this too? Forward them this email." },
    ],
  },
  {
    id: "thankyou", name: "Thank you and review request", use: "After a purchase or service, thank them and ask for a review.",
    subject: "Thank you, {{first_name}}. How did we do?",
    preheader: "Your feedback takes one minute and helps a lot.",
    blocks: [
      { type: "heading", text: "Thank you for choosing [Brand]" },
      { type: "text", text: "Hi {{first_name}}, we hope you are enjoying [what they bought]." },
      { type: "text", text: "Would you share a quick review? It helps other people find us, and it tells us what to keep doing." },
      { type: "button", label: "Leave a review", url: "https://[review-link]" },
      { type: "text", text: "If anything wasn't right, reply to this email and we will fix it." },
    ],
  },
];
