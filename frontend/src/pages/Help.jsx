import { Link } from "react-router-dom";
import { Page } from "@/components/ui";

const STEPS = [
  ["List it or find it", "Add a photo of something you don't need, or browse what's free near you."],
  ["Ask and pick", "People ask for an item and say why. The giver chooses who gets it."],
  ["Meet and hand over", "Set a time and a public place in the chat. Then mark it collected."],
];
const QA = [
  ["Is everything really free?", "Yes. Posts that ask for money are refused. If someone asks you to pay, report the chat."],
  ["How do I get picked?", "Say how you'd use it and when you can collect it. Givers can see how many items you've given and received, and whether you've missed a pickup."],
  ["Why is my item being checked?", "Some words and photos are held until a person looks at them, because they may be something that isn't allowed. You'll get an update when it's done."],
  ["What if they don't turn up?", "After the agreed time, open the chat and choose \"Plans fell through\". You can say they didn't come. The item goes back up for others."],
  ["How long does an item stay up?", "30 days. We tell you before it comes down, and you can renew it."],
  ["Who can see where I live?", "No one. Others see your city and a rough distance. Agree on a public place to meet."],
];

export default function Help() {
  return (
    <Page narrow>
      <h1 className="text-3xl sm:text-4xl">How it works</h1>
      <ol className="mt-8 space-y-6">
        {STEPS.map(([t, b], i) => <li key={t} className="border-t-2 border-ink pt-4"><h2 className="text-xl">{i + 1}. {t}</h2><p className="mt-1 leading-relaxed text-gray">{b}</p></li>)}
      </ol>
      <h2 className="mt-14 text-2xl">Questions</h2>
      <div className="mt-4 divide-y divide-line border-y border-line">
        {QA.map(([q, a]) => <details key={q} className="group"><summary className="cursor-pointer py-4 font-semibold">{q}</summary><p className="pb-5 leading-relaxed text-gray">{a}</p></details>)}
      </div>
      <p className="mt-8 text-gray">Read the <Link className="link" to="/rules">rules and safety advice</Link>, or write to <a className="link" href="mailto:contact@trenston.com">contact@trenston.com</a>.</p>
      <p className="mt-10 text-sm text-gray">City data from <a className="link" href="https://www.geonames.org/">GeoNames</a>, CC BY 4.0.</p>
    </Page>
  );
}
