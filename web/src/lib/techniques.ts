// Work techniques Core reminds of (Home, "Core reminds you"): how to write,
// ask, answer and tell a story at work, most with words to use, and a few
// habits. They take turns with the owner's own lines (lib/quotes.ts).

export interface Technique {
  do: string;
  // What it replaces, and what to say or write in its place.
  not?: string;
  say?: string;
}

export const TECHNIQUE_GROUPS: { name: string; lines: Technique[] }[] = [
  { name: "Writing at work", lines: [
    { do: "Put the outcome in the subject line.", not: "Project update", say: "Project X is done, 15% ahead of target" },
    { do: "Put the ask in your first line, then explain.", say: "I need your approval on X by Thursday. Context below." },
    { do: "Give every ask a date and an owner.", not: "Can someone look at this?", say: "Ana, can you review this by Friday noon?" },
    { do: "Start the update with what changed, not with what you did.", not: "I worked on the pipeline", say: "Releases now take 10 minutes instead of 40" },
    { do: "Put a number on it, even a rough one.", not: "It's much faster now", say: "It loads in about 2 seconds, down from 9" },
    { do: "Say what you need from the reader. If it's nothing, say that.", say: "No action needed. This is so you're not surprised on Monday." },
    { do: "Cut your message in half before you send it. Keep the half they'd act on." },
  ] },
  { name: "Being seen", lines: [
    { do: "When it goes well, tell the people it matters to, and name who helped.", say: "The team finished X and we saw Y. Thanks to A and B, who made it happen." },
    { do: "Share the problem that didn't happen.", say: "We caught this in testing. In production it would have stopped checkout." },
    { do: "Write down one win a week, with its number. You'll need it at review time." },
    { do: "If someone takes credit for your idea, take the next step out loud.", say: "Glad that idea landed. Let me walk everyone through what comes next." },
  ] },
  { name: "Problems and pressure", lines: [
    { do: "Answer important messages fast, even without the answer.", say: "Got it. I'm looking into this and will update you by 3 PM." },
    { do: "Never bring only the problem.", not: "We have a problem", say: "Here's what happened, here's the impact, and here are two options" },
    { do: "Bring options, then say which one you'd pick.", say: "We can do A or B. I'd go with A, because it's safer for customers." },
    { do: "Give bad news early, plainly, and with the next step.", say: "We'll miss Friday. The new date is Tuesday, and here's what changed." },
    { do: "Say what you know, what you don't, and when you'll know more.", say: "Logins are down. We don't know why yet. Next update at 2:30." },
    { do: "When they want an answer right now, buy time honestly.", say: "If I have to answer now, it's no. Give me until tomorrow for a real one." },
    { do: "Own a mistake in one sentence, then move to the fix.", say: "I missed that. It's fixed, and this check stops it happening again." },
  ] },
  { name: "Holding your ground", lines: [
    { do: "When you're interrupted, finish.", say: "Hold that thought. Let me finish, then I want to hear yours." },
    { do: "When they say you're overthinking it, talk about the risk.", say: "Maybe. Which risk are you OK owning if I'm right?" },
    { do: "When your idea is shot down with no reason, ask for the bar.", say: "What would you need to see for this to work?" },
    { do: "When it's “we've always done it this way”, respect it, then question it.", say: "That made sense when we set it up. Is it still the best option today?" },
    { do: "When someone calls you difficult, ask for the detail.", say: "If something I'm doing is a problem, tell me exactly what, and I'll look at it." },
    { do: "When a joke has a point in it, ask for the point.", say: "I can take a joke. Want to say that one straight?" },
    { do: "When an opinion sounds like a fact, ask which it is.", say: "Is that from data or experience? Either's fine." },
    { do: "You can understand someone and still disagree.", say: "I heard you. I just landed somewhere else." },
    { do: "When it's “don't take it personally”, bring it back to the work.", say: "I won't. Let's keep it about the work, and keep it specific." },
    { do: "When they question your expertise, open the door.", say: "Fair question. Which part do you want me to walk through?" },
    { do: "Stay calm and be specific. People forget the clever reply and remember who stayed steady." },
  ] },
  { name: "Speaking like a leader", lines: [
    { do: "Say your point first, then the reasons.", say: "We should wait a week. Two reasons." },
    { do: "Say how many points you have, then make them.", say: "Three things: the cost, the risk, and what I'd do." },
    { do: "Drop the words that shrink you.", not: "Sorry, I just think maybe we could…", say: "I suggest we…" },
    { do: "Pause before you answer. Two seconds of quiet sounds like thinking." },
    { do: "End on your point and stop talking. Let the silence do the work." },
    { do: "Asked something you don't know? Say so, and say when you will.", say: "I don't know yet. I'll have it for you by tomorrow." },
    { do: "Ask the question nobody has asked.", say: "What does this change for the customer?" },
    { do: "Close the meeting by saying who does what, by when.", say: "So: I send the plan today, and you decide by Wednesday." },
  ] },
  { name: "Telling the story", lines: [
    { do: "Say what it means for the business, not how it works.", not: "We added a second region", say: "If one site goes down, customers can still pay" },
    { do: "Tell it as before, what changed, and now.", say: "We used to lose an hour a week to this. We automated it. Now it's zero." },
    { do: "Start with one person, then the numbers.", say: "A customer tried to pay three times last night. She was one of 400." },
    { do: "Say what's at stake before you say the plan.", say: "If we do nothing, the sale weekend is at risk. Here's the plan." },
    { do: "Make it like something they already know.", say: "A backup you've never tested is a spare tyre you've never checked." },
  ] },
  { name: "Habits of successful people", lines: [
    { do: "Never talk yourself down.", not: "I'm bad at this", say: "I'm still learning this" },
    { do: "Make decisions quickly. You can correct a decision, but not a delay." },
    { do: "Be disciplined. Don't let your emotions take over." },
    { do: "Price your work by what it's worth to the customer, not by how long it takes you.", not: "It only takes me 10 minutes, so it's cheap", say: "This saves you thousands. The price is based on that." },
    { do: "Make your own decisions, whatever other people believe." },
  ] },
  { name: "Getting it done", lines: [
    { do: "Do the hard thing first, before you open your messages." },
    { do: "Pick the one thing that would make today a good day. Do that one." },
    { do: "Stuck on starting? Work on it for ten minutes. You can stop after." },
    { do: "One thing at a time. Close the tabs that belong to something else." },
    { do: "Stop for the day in the middle of something easy, so tomorrow starts fast." },
    { do: "Write down where you stopped and the next step before you close the laptop.", say: "Next: fix the failing test in export, then deploy." },
    { do: "Make it smaller until you could finish it today.", not: "Redesign the dashboard", say: "Fix the first screen, and show it to one person" },
    { do: "A good plan now beats a perfect one next week." },
    { do: "Protect two hours a day that nobody can book.", say: "I'm heads-down until 11. I'll reply right after." },
  ] },
  { name: "Building and learning", lines: [
    { do: "Read the whole error message. The answer is often in the last line." },
    { do: "Find out why it broke before you change anything." },
    { do: "Change one thing, then check. Two changes at once teach you nothing." },
    { do: "If you can't explain it simply, go back and read it again." },
    { do: "Ask after you've tried, and say what you tried.", not: "It doesn't work", say: "I expected X and got Y. I've ruled out A and B. What am I missing?" },
    { do: "The simplest thing that works is easier to fix at 2 AM." },
    { do: "Delete the code nobody uses. You never have to maintain it again." },
    { do: "Build something small with what you just learned, today." },
    { do: "Write down what surprised you. That's the part you didn't know." },
  ] },
  { name: "Working with people", lines: [
    { do: "Listen for what they need, not only for what they ask.", say: "What would this let you do?" },
    { do: "Praise in public, and say exactly what was good.", not: "Great job!", say: "Your rollback plan saved us an hour last night." },
    { do: "Give hard feedback in private, about the work.", say: "The demo ran long and lost them. Next time, open with the result." },
    { do: "Say no to the task, not to the person.", say: "I can't take this on this week. I could look at it on Monday." },
    { do: "Repeat back what you heard before you answer.", say: "So the date matters more than the scope. Is that right?" },
    { do: "Thank the person who told you something you didn't want to hear." },
    { do: "Keep small promises. That's where trust comes from." },
  ] },
  { name: "Looking after yourself", lines: [
    { do: "Sleep on it. Most hard problems look smaller in the morning." },
    { do: "Get up and walk for five minutes. The answer often comes on the way back." },
    { do: "Compare yourself to who you were a year ago, not to anyone else." },
    { do: "Rest before you're tired, not after you've burned out." },
    { do: "A bad day is one day. Do one small thing right, then go home." },
  ] },
];

export const TECHNIQUES: Technique[] = TECHNIQUE_GROUPS.flatMap((g) => g.lines);
