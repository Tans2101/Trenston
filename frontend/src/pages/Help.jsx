import { Link } from "react-router-dom";
import { Page } from "@/components/ui";
import { Questions } from "@/pages/HomeSections";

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
      <p className="mt-4 text-lg leading-relaxed text-gray">Someone lists a thing they don't need. You say why you'd like it. They pick a person, you agree on a time and a public place, and it goes home with you.</p>
      <div className="mt-10"><Questions items={QA} /></div>
      <p className="mt-8 text-gray">Read the <Link className="link" to="/rules">rules and safety advice</Link>, or write to <a className="link" href="mailto:contact@trenston.com">contact@trenston.com</a>.</p>
      <p className="mt-10 text-sm text-gray">City data from <a className="link" href="https://www.geonames.org/">GeoNames</a>, CC BY 4.0.</p>
    </Page>
  );
}
