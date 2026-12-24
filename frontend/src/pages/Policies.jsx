import { Link } from "react-router-dom";
import { Page } from "@/components/ui";

const UPDATED = "25 December 2026";
/** The person legally responsible for the site. Also named on the About page. */
const OPERATOR = "Stuti Dhawan";

const Doc = ({ title, intro, dated, children }) => (
  <Page narrow>
    <h1 className="text-3xl sm:text-4xl">{title}</h1>
    {intro && <p className="mt-4 text-lg leading-relaxed text-gray">{intro}</p>}
    {dated && <p className="mt-3 text-sm text-gray">Last updated {UPDATED}</p>}
    <div className="mt-9 space-y-9 leading-relaxed">{children}</div>
  </Page>
);
const Part = ({ id, title, items, children }) => (
  <section id={id} className="scroll-mt-24">
    <h2 className="text-xl">{title}</h2>
    {children && <div className="mt-3 space-y-3">{children}</div>}
    {items && <ul className="mt-3 list-disc space-y-1.5 pl-5 marker:text-gray">{items.map((i) => <li key={i}>{i}</li>)}</ul>}
  </section>
);
const Mail = () => <a className="link" href="mailto:contact@trenston.com">contact@trenston.com</a>;

export const Safety = () => (
  <Doc title="Safety and rules" intro="Most handovers are two neighbours and a lamp. This page covers the rest.">
    <Part id="meeting" title="Meeting up" items={[
      "Pick a busy public place in the daytime, such as a mall entrance, a cafe or a lobby.",
      "Tell someone where you're going, or bring them along.",
      "Keep your home address to yourself. Trenston never shows it.",
      "Check the item before you take it, and again before you use it.",
      "If something feels off, leave. You don't owe anyone a reason.",
    ]} />
    <Part id="money" title="If someone asks for money">
      <p>Nothing on Trenston costs anything. That includes deposits, reservation fees, delivery fees and codes sent to your phone. If someone asks for any of these, don't pay, and report the chat.</p>
    </Part>
    <Part id="rules" title="The rules" items={[
      "You must be 18 or older to have an account.",
      "Everything is free. No selling, trading, tips or fees.",
      "Only list things that are yours to give, and be honest about what's broken or missing.",
      "Ask for things you'll use, or pass on to someone who needs them. Don't resell them.",
      "Turn up when you said you would, or say early that you can't.",
      "Be decent. No harassment, threats, hate or sexual messages.",
    ]} />
    <Part id="not-allowed" title="What can't be listed" items={[
      "Weapons, ammunition, fireworks, or anything made to look like a weapon",
      "Alcohol, tobacco, vapes, drugs, medicine and prescription items",
      "Animals",
      "Homemade, opened or expired food",
      "Used helmets, child car seats, cots and gas tanks, which can fail without looking damaged",
      "Used underwear, adult items, IDs, SIM cards and bank cards",
      "Anything stolen, fake, recalled or illegal to own or give away",
    ]} />
    <Part id="report" title="Reporting and blocking">
      <p>Every item, wanted post and chat has a Report link. A person reads each report, and the other side isn't told who sent it. Reports about child safety or threats hide the item straight away.</p>
      <p>Blocking someone hides you from each other and cancels any pickup between you. They aren't told.</p>
      <p>We can remove posts, close accounts and pass information to the authorities when the law calls for it. We have no tolerance for the abuse or exploitation of children, and we report it.</p>
    </Part>
    <Part id="help-now" title="If you're in danger">
      <p>Call 911 anywhere in the Philippines. Once you're safe, report the chat or write to <Mail /> so we can act on the account.</p>
    </Part>
    <Part id="security" title="How we protect your account" items={[
      "Your email address has to be confirmed before you can list, ask or message.",
      "Your password is handled by Clerk, a sign-in company. We never see it.",
      "Your connection to the site is encrypted.",
      "We strip hidden details from photos, including where they were taken.",
      "Your email address isn't shown to other members. Contact details are shown only to the people you choose.",
      "Posts with certain words are held until a person has looked at them.",
    ]}>
      <p>No website can promise perfect security. Use a password you don't use anywhere else, and tell us at <Mail /> if you spot a weakness or something odd on your account.</p>
    </Part>
  </Doc>
);

export const Privacy = () => (
  <Doc title="Privacy notice" dated intro="What we collect, why, who sees it, and how to get it back or get rid of it.">
    <Part title="Who we are">
      <p>Trenston is a free marketplace based in BGC, Taguig, Philippines. Its legal operator is {OPERATOR}. We decide how the information on this site is used, and we follow the Data Privacy Act of 2012 (Republic Act No. 10173).</p>
      <p>Write to <Mail /> with "Privacy" in the subject to reach the person responsible for data protection.</p>
    </Part>
    <Part title="What we collect" items={[
      "Account: your name, email address, and when you confirmed you're 18 or older and agreed to the terms",
      "Place: the city you choose. If you share your location, we round it to about 1 km before saving it",
      "What you post: items, photos, wanted posts, requests, messages, pickup times and thank-you notes",
      "Contact details, only if you add them to an item",
      "Your alerts, saved items, reports and blocks, and any missed pickups reported about you",
      "Technical records our hosting companies keep, such as your IP address, browser and the time of a visit",
    ]} />
    <Part title="Why we use it" items={[
      "To run your account and connect people giving things with people who want them. This is needed to provide the service you signed up for.",
      "To show your location or contact details to others. We do this because you chose to add them.",
      "To send important emails, such as sign-in codes and changes to these terms. We don't email you about messages or requests, or send marketing.",
      "To keep the site safe, look into reports and stop misuse. This is in our interest and in every member's.",
      "To meet legal duties, such as answering a lawful request from the authorities.",
    ]}>
      <p>We don't sell your information, show ads, or use your posts and messages for advertising.</p>
    </Part>
    <Part title="Who sees it" items={[
      "Anyone, including on your public page: your items and wanted posts, your first name and last initial, your city, a rough distance, how many items you've given and when you joined.",
      "A giver you message: also how many items you've received and any missed pickups.",
      "Someone you chat with: the messages and pickup details in that chat.",
      "Contact details on an item: only the person you pick, or any signed-in member if you choose that.",
      "The people who run Trenston: posts, reports, and a chat only when someone in it reports it.",
      "Your email address and full name are never shown to other members.",
    ]} />
    <Part title="Companies that help us">
      <p>Clerk handles sign-in, MongoDB Atlas stores our data, Cloudflare stores photos, Resend sends emails, and Render and Vercel run the site. If you sign in with Google, Google tells us your name and email address. These companies may only use your information to provide their service to us. Some of them store or handle it outside the Philippines.</p>
      <p>We may also share information with the authorities when the law requires it, or to protect someone from serious harm.</p>
    </Part>
    <Part title="How long we keep it" items={[
      "Your account, items and messages: until you delete them or your account. An item that has gone stays in your account's history.",
      "Contact details on an item: deleted when the item has gone or is removed.",
      "Updates in your inbox: 60 days.",
      "Reports: one year after they're closed, along with a copy of what was reported. This stays even if the post or account is deleted. We may keep it longer if the law or an investigation requires it.",
    ]}>
      <p>Copies held in backups can take a little longer to clear.</p>
    </Part>
    <Part title="Your rights" items={[
      "Be told how your information is used, and ask for a copy of it",
      "Correct it if it's wrong",
      "Have it deleted or blocked",
      "Object to how it's used, or take back your consent",
      "Take your information elsewhere",
      "Claim damages if it was misused",
      "Complain to the National Privacy Commission at privacy.gov.ph",
    ]}>
      <p>You can download your information, change your name and place, or delete your account yourself, on your account page. For anything else, write to <Mail />.</p>
    </Part>
    <Part title="Cookies and storage">
      <p>We use cookies to keep you signed in, and your browser's storage to remember the area you're looking in. We don't use advertising or tracking cookies.</p>
    </Part>
    <Part title="Keeping it secure">
      <p>We encrypt connections, limit who can reach the data, and remove hidden details from photos. If a breach puts you at real risk, we'll tell you and the National Privacy Commission within the time the law sets, which is generally 72 hours.</p>
    </Part>
    <Part title="Under 18">
      <p>Trenston is for adults. If you think someone under 18 has an account, write to <Mail /> and we'll look into it and remove it.</p>
    </Part>
    <Part title="Changes"><p>If we change something that matters, we'll tell members before it takes effect. The date at the top shows the latest version.</p></Part>
  </Doc>
);

export const Terms = () => (
  <Doc title="Terms of service" dated intro="The agreement between you and Trenston. By making an account or using the site, you accept it.">
    <Part title="1. Who runs this"><p>Trenston is a free marketplace based in BGC, Taguig, Philippines, founded by Tansher Dhawan. Its legal operator is {OPERATOR}, and this agreement is with them. "We" and "us" mean Trenston and its legal operator. You can reach us at <Mail />.</p></Part>
    <Part title="2. Who can join"><p>You must be 18 or older and able to enter into a contract. Anyone can look around without an account. Use your real name, keep one account, and look after your sign-in details. An organization can join through an adult who is allowed to act for it.</p></Part>
    <Part title="3. What Trenston is"><p>A place where people give things away. Nothing may be sold, rented, traded or auctioned here, and nobody may charge a fee, a deposit or a tip for an item.</p></Part>
    <Part title="4. Our part, and what isn't">
      <p>We provide the site. The gift is between the giver and the person who receives it. We don't own, store, inspect, deliver or guarantee items, and we don't check the identity or background of members.</p>
    </Part>
    <Part title="5. If you're giving" items={[
      "The item must be yours to give, legal, and allowed by our rules.",
      "Describe it honestly, including faults and anything that could make it unsafe.",
      "You choose who gets it. Don't choose or refuse someone for a reason the law forbids.",
      "The item becomes theirs when you hand it over, and you can't ask for it back or for payment later.",
      "If it's worth more than ₱5,000, Philippine law requires the gift and its acceptance to be in writing. Write and accept it before you hand the item over.",
    ]} />
    <Part title="6. If you're receiving" items={[
      "Messaging someone doesn't reserve the item. The giver decides.",
      "Look at the item before you accept it. You take it as it is.",
      "Check that it's safe before you use it, above all anything electrical or meant for a child.",
      "Don't collect things to resell.",
    ]} />
    <Part title="7. How to behave"><p>Follow the <Link className="link" to="/safety#rules">rules</Link>, including <Link className="link" to="/safety#not-allowed">what can't be listed</Link>. Don't break the law, pretend to be someone else, collect other members' information, send spam, or try to break, overload or copy the site.</p></Part>
    <Part title="8. What you post"><p>It stays yours. You allow us to store it, resize it and show it on Trenston, and in links to it, for as long as it's posted. You confirm you have the right to post it. If you think something here uses your work without permission, write to us.</p></Part>
    <Part title="9. Removing posts and accounts"><p>We may hold or remove a post, or limit or close an account, if it breaks these terms, puts someone at risk, or if the law requires it. We'll tell you when we remove something, unless that could cause harm. If you think we got it wrong, write to <Mail /> and a person will look again. You can delete your account at any time.</p></Part>
    <Part title="10. No guarantees"><p>Trenston is free and offered as it is. We work to keep it running and safe, but we can't promise it will always be available, or that every item, post or member is what they seem.</p></Part>
    <Part title="11. Responsibility">
      <p>You're responsible for what you give, what you accept and how you meet. As far as Philippine law allows, we aren't liable for loss or harm caused by an item, by another member, or by the site being unavailable.</p>
      <p>Nothing in these terms limits liability that the law doesn't allow us to limit, such as for our own fraud or gross negligence, or takes away rights you have by law.</p>
    </Part>
    <Part title="12. Privacy"><p>Our <Link className="link" to="/privacy">privacy notice</Link> explains what we do with your information.</p></Part>
    <Part title="13. Changes"><p>We may change the site or these terms. If a change matters, we'll tell members first and, when needed, ask you to agree again. If you don't agree, you can delete your account.</p></Part>
    <Part title="14. Disputes"><p>Philippine law applies. Write to us first, and we'll try to sort it out within 30 days. After that, the proper courts of Taguig City can decide it, unless the law gives you the right to go elsewhere.</p></Part>
    <Part title="15. If part of this doesn't hold"><p>If a court finds that one part can't be enforced, the rest still applies.</p></Part>
  </Doc>
);
