import { Link } from "react-router-dom";
import { Page } from "@/components/ui";

function Questions({ items }) {
  return (
    <div className="border-t border-ink">
      {items.map(([q, a]) => (
        <details key={q} className="group border-b border-line">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-lg font-semibold tracking-tight hover:text-navy [&::-webkit-details-marker]:hidden">
            {q}<span aria-hidden className="text-2xl font-normal leading-none transition-transform group-open:rotate-45">+</span>
          </summary>
          <p className="max-w-2xl pb-6 leading-relaxed text-gray">{a}</p>
        </details>
      ))}
    </div>
  );
}

const QA = [
  ["What's the catch?", "There isn't one. The giver wants the space back and you want the thing. We don't take a cut, because there's nothing to take a cut of."],
  ["Is any of it actually good?", "Some of it is nearly new. Some of it needs a screwdriver. Every listing has photos and a condition, so you'll know before you go."],
  ["Why would anyone give away something decent?", "Selling a used lamp means haggling with strangers over a used lamp. Plenty of people would rather see it go to someone who wants it."],
  ["Is it safe to meet someone?", "Meet in a busy public place, in daylight, and tell somebody where you're going. Nobody on here can see your address."],

  ["Is everything really free?", "Yes. Posts that ask for money are refused. If someone asks you to pay, report the chat."],
  ["How do I get picked?", "Message the giver with how you'd use it and when you can collect it. Givers can see how many items you've given and received, and whether you've missed a pickup."],
  ["Can I message people?", "Yes, straight from any item. The chat stays open until the item has gone. If you send three messages, wait for a reply before sending more."],
  ["Can I leave my number or Messenger?", "Yes, there's a box for it when you list something. You choose whether only the person you pick can see it, or any signed-in member. It's never shown to people who aren't signed in."],
  ["What do I do when it's gone?", "Open the item and choose \"Mark as gone\". It comes off the board and everyone else who asked is told, so nobody keeps asking."],
  ["Why is my item being checked?", "Some words are held until a person looks at them, because they may be something that isn't allowed. You'll get an update when it's done."],
  ["What if they don't turn up?", "After the agreed time, open the chat and choose \"Plans fell through\". You can say they didn't come. The item goes back up for others."],
  ["How long does an item stay up?", "30 days. We tell you before it comes down, and you can renew it."],
  ["Who can see where I live?", "No one. Others see your city and a rough distance. Agree on a public place to meet."],
];

export default function Help() {
  return (
    <Page narrow>
      <h1 className="text-3xl sm:text-4xl">How it works</h1>
      <p className="mt-4 text-lg leading-relaxed text-gray">Someone lists a thing they don't need. You message them and say why you'd like it. They pick a person, you agree on a time and a public place, and it goes home with you.</p>
      <div className="mt-10"><Questions items={QA} /></div>
      <p className="mt-8 text-gray">Read the <Link className="link" to="/rules">rules and safety advice</Link>, or write to <a className="link" href="mailto:contact@trenston.com">contact@trenston.com</a>.</p>
      <p className="mt-10 text-sm text-gray">City data from <a className="link" href="https://www.geonames.org/">GeoNames</a>, CC BY 4.0.</p>
    </Page>
  );
}
