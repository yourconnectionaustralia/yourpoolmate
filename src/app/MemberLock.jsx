// What a free trial shows in place of a members-only feature: what it does,
// the price, and the button to join. The rule for who sees it is in
// supabase/functions/_shared/paid-features.js.
import { offerCopy } from '../lib/stripeCheckout.js';
import { CheckoutButton } from './checkout/Checkout.jsx';
import { Icon } from './icons.jsx';

export const LOCKS = {
  chat: {
    title: 'Ask Mate',
    lead: "Ask any pool question in plain English. Mate knows your litres, your latest readings and today's plan.",
    points: ['Why the water is cloudy, and what to do first', 'How long to wait after adding chlorine', '5 chats a month, up to 10 questions in each'],
  },
  costs: {
    title: 'Costs',
    lead: 'See what your pool chemicals really cost you, from the prices you paid.',
    points: ['Your spend by month, season or year', 'Which chemicals the money goes on', 'How it compares with the period before'],
  },
  export: {
    title: 'Your water record, ready to hand over',
    lead: 'Every test you log is already being saved with its date. Members can hand the whole record to a builder, an equipment maker or a buyer.',
    points: ['A dated PDF, with your printout photos', 'Spreadsheets of your tests and events', 'A link anyone can open without an account'],
  },
  chlorinator: {
    title: 'Connect my iAquaLink',
    lead: "Got a Zodiac chlorinator on the iAquaLink app? We'll read its output, pH, ORP and water temperature every time you test.",
    points: [],
  },
};

export function MemberTag() {
  return <span className="member-tag">{Icon.lock}Members</span>;
}

// `page` draws it as a whole screen with its own title; otherwise it is a card.
export function MemberLock({ feature, pricing, page = false, children }) {
  const lock = LOCKS[feature];
  const copy = offerCopy(pricing);
  const Title = page ? 'h1' : 'h2';
  return (
    <section className={page ? 'member-lock-page' : 'card-section'} aria-label={`${lock.title}, members only`}>
      <Title className={page ? 'page-title' : 'plan-h2'}>{lock.title}</Title>
      <div className={page ? 'card-section member-lock' : 'member-lock'}>
        <MemberTag />
        <p>{lock.lead}</p>
        {lock.points.length > 0 && <ul>{lock.points.map((p) => <li key={p}>{Icon.check}<span>{p}</span></li>)}</ul>}
        <p className="member-lock-price">
          {copy.known ? `Comes with membership: ${copy.priceLabel} ${copy.founding ? 'once, for life' : 'a year'}.` : 'Comes with membership.'}
        </p>
        <CheckoutButton block className="btn btn-primary btn-block" label={copy.claimLabel} />
        {children}
      </div>
    </section>
  );
}
