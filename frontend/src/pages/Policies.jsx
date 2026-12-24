import { Page } from "@/components/ui";

const Doc = ({ title, intro, children }) => (
  <Page narrow><h1 className="text-3xl sm:text-4xl">{title}</h1>{intro && <p className="mt-4 text-lg leading-relaxed text-gray">{intro}</p>}<div className="mt-9 space-y-9 leading-relaxed">{children}</div></Page>
);
const Part = ({ title, items, children }) => (
  <section><h2 className="text-xl">{title}</h2>{items && <ul className="mt-3 list-disc space-y-1.5 pl-5 marker:text-gray">{items.map((i) => <li key={i}>{i}</li>)}</ul>}{children && <div className="mt-3 space-y-3">{children}</div>}</section>
);
const Mail = () => <a className="link" href="mailto:contact@trenston.com">contact@trenston.com</a>;

export const Rules = () => (
  <Doc title="Rules and safety" intro="Short, so everyone can follow them.">
    <Part title="Giving and asking" items={["Everything is free. No money, trades or tips.", "Describe things honestly, including what's broken or missing.", "Only ask for what you'll use yourself or pass on to someone who needs it. Don't resell it.", "Turn up when you said you would. If you can't, say so in the chat."]} />
    <Part title="Meeting up" items={["Meet in a busy public place in the daytime, such as a mall entrance, cafe or lobby.", "Never go into someone's home, and never share your home address.", "If you're under 18, only go to a pickup with a parent or guardian.", "If something feels wrong, leave. Then report it."]} />
    <Part title="What you can't give" items={["Weapons, or anything made to look like one", "Alcohol, tobacco, vapes, drugs and medicine", "Animals", "Homemade, opened or expired food", "Used helmets, car seats, cots and gas tanks, which can fail without looking damaged", "Underwear, adult items, IDs and SIM cards", "Anything stolen, fake or recalled"]} />
    <Part title="What happens if rules are broken"><p>Posts can be held or removed, and accounts can be banned. If you're in danger, contact the police first. In the Philippines, call 911. Then tell us at <Mail />.</p></Part>
  </Doc>
);

export const Privacy = () => (
  <Doc title="Privacy" intro="What we keep, who sees it and how to delete it.">
    <Part title="What we keep" items={["Your name and email address, from when you sign in", "The city you choose, or your location blurred to about 1 km if you share it", "The items, photos, wanted posts, alerts, requests and messages you add", "Contact details, only if you choose to add them to an item. We delete them when the item has gone", "Reports and blocks", "That you confirmed you're allowed to use this, and when"]} />
    <Part title="Who sees it" items={["Anyone can see your items and wanted posts, with your first name, last initial, city, how many items you've given, when you joined and a rough distance.", "If you add contact details to an item, only the person you pick sees them, or any signed-in member if you choose that.", "A giver you ask can also see how many items you've received and any missed pickups.", "Only you and the other person see your chat. If one of you reports it, the people who run this site can read it.", "Your email address is never shown to other members."]} />
    <Part title="Photos"><p>We remove hidden details from photos before saving them, including where they were taken.</p></Part>
    <Part title="Companies that help us run this"><p>Clerk handles sign-in, MongoDB Atlas stores the data, Cloudflare stores photos, Resend sends email, and Render and Vercel run the site. We don't sell your information or show ads.</p></Part>
    <Part title="Deleting your data"><p>You can download your data or choose "Delete account" on your account page. That removes your account, items and photos, and blanks your messages. For questions, or if you're a parent who wants a child's account removed, write to <Mail />.</p></Part>
  </Doc>
);

export const Terms = () => (
  <Doc title="Terms" intro="By using this site, you agree to these terms.">
    <Part title="Who can use it"><p>You must be 18 or older, or have a parent or guardian who agrees and comes with you to pickups. One account per person.</p></Part>
    <Part title="Our role"><p>We run the marketplace. We don't own, inspect, deliver or guarantee the items, and we aren't part of the arrangement between giver and receiver. Check an item before you take it and before you use it.</p></Part>
    <Part title="Your part"><p>Only give away things that are yours to give, follow the rules, and treat people decently. You keep the rights to what you post, and you let us show it on this site.</p></Part>
    <Part title="Changes and closing accounts"><p>We can remove posts or accounts that break the rules, and we may change or stop the service. You can delete your account at any time.</p></Part>
    <Part title="Your legal rights"><p>Nothing here takes away rights you have under Philippine law. Questions go to <Mail />.</p></Part>
  </Doc>
);
