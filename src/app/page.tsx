import Link from 'next/link';
import Image from 'next/image';
import { ArrowDown, ArrowRight, Check, Compass, Flame, Heart, MapPin, Settings, ShieldCheck, Sparkles, Users } from 'lucide-react';

const cities = ['Manchester', 'London', 'Bristol', 'Southampton', 'Edinburgh', 'Dublin', 'Llangollen'];

export default function HomePage() {
  return (
  <>
    <main className="landing min-h-screen overflow-hidden">
      <header className="landing-header">
        <Link href="/" className="landing-brand" aria-label="Lantern home">
          <span className="brand-mark"><Flame size={21} fill="currentColor" /></span>
          <span>lantern<span className="brand-period">.</span></span>
        </Link>
        <nav className="landing-nav" aria-label="Main navigation">
          <a href="#how-it-works">How it works</a><a href="#our-promise">Our promise</a>
          <Link href="/community" className="nav-explore">Explore your city</Link>
          <Link href="/supporter" className="nav-signin">Support Lantern</Link>
          <Link href="/sign-in" className="nav-signin">Sign in</Link>
          <Link href="/sign-up" className="nav-cta">Join Lantern <ArrowRight size={15} /></Link>
        </nav>
      </header>

      <section className="landing-hero">
        <div className="hero-copy">
          <p className="eyebrow"><span /> LGBTQ+ community, close to home</p>
          <h1>Good things<br />happen <em>together.</em></h1>
          <p className="hero-intro">New city, new chapter, or just fancy getting out? Lantern helps LGBTQ+ people find their people through small plans and welcoming local spaces.</p>
          <div className="hero-actions">
            <Link href="/sign-up" className="button-primary">Find your people <ArrowRight size={17} /></Link>
            <a href="#how-it-works" className="text-link">Get to know Lantern <ArrowDown size={15} /></a>
          </div>
          <div className="hero-proof"><div className="avatar-stack"><i>J</i><i>M</i><i>A</i><i>+</i></div><span>From new places to familiar faces and safe spaces.</span></div>
        </div>
        <div className="hero-art" aria-label="Lantern watching over a welcoming neighborhood at dusk">
          <Image src="/lantern-neighborhood.svg" alt="A glowing lantern on a windowsill overlooking a welcoming neighborhood at dusk" width={520} height={440} className="hero-illustration" priority />
          <div className="art-note note-top"><Sparkles size={15} /> Low pressure, always</div>
          <div className="art-note note-bottom"><MapPin size={15} /> Your neighbourhood, your pace</div>
        </div>
      </section>

      <section className="city-strip" aria-label="Lantern launch cities">
        <span className="strip-label"><MapPin size={14} /> FIND US IN</span>
        {cities.map((city) => <span className="city-name" key={city}>{city}</span>)}
      </section>

      <section id="how-it-works" className="how-section">
        <div className="section-heading"><p className="eyebrow">A softer start</p><h2>Make a little room<br />for <em>good company.</em></h2><p>Lantern makes it easier for LGBTQ+ people to find community nearby, one easy next step at a time.</p></div>
        <div className="steps-grid">
          <article className="step-card"><span className="step-number">01</span><span className="step-icon"><Compass /></span><h3>Find your corner</h3><p>Choose your city and see friendly plans happening close by.</p></article>
          <article className="step-card"><span className="step-number">02</span><span className="step-icon"><Users /></span><h3>Start small</h3><p>Join a walk, grab a coffee, or host something that feels like you.</p></article>
          <article className="step-card"><span className="step-number">03</span><span className="step-icon"><Heart /></span><h3>Feel at home</h3><p>Meet at welcoming local spaces and let familiar faces find you.</p></article>
        </div>
      </section>

      <section id="our-promise" className="promise-section">
        <div className="promise-art"><div className="promise-halo"><ShieldCheck size={56} strokeWidth={1.2} /></div><span className="promise-star">✳</span><span className="promise-dot" /></div>
        <div className="promise-copy"><p className="eyebrow">A place for LGBTQ+ people</p><h2>Belonging should<br />feel <em>like you.</em></h2><p>However you identify, and wherever you are on your journey, you deserve community at your own pace. Come solo, bring a friend, keep it alcohol-free, or ask for step-free access. Find the details that help you feel comfortable saying hello.</p><ul><li><Check size={16} /> Welcoming plans and local queer community</li><li><Check size={16} /> Sober-friendly and accessible options</li><li><Check size={16} /> Small gatherings with room to be yourself</li></ul></div>
      </section>

      <section className="last-call"><div><p className="eyebrow">Your next hello is nearby</p><h2>Let’s make this<br /><em>city feel smaller.</em></h2></div><Link href="/community" className="button-primary">Explore Lantern <ArrowRight size={17} /></Link><Sparkles className="call-sparkle" size={28} /></section>
      <footer className="landing-footer"><Link href="/" className="landing-brand"><span className="brand-mark"><Flame size={18} fill="currentColor" /></span><span>lantern<span className="brand-period">.</span></span></Link><span>From new places to familiar faces and safe spaces.</span><Link href="/admin/crm">Staff</Link><Link href="/brand-guide.html">Brand Guide</Link></footer>
    </main>
    <Link href="/admin/crm" aria-label="Lantern staff CRM" title="Staff CRM" className="fixed bottom-4 left-4 z-50 grid size-11 place-items-center rounded-full border border-[#183A1D]/25 bg-[#FAF8EF] text-[#183A1D]/75 shadow-md transition hover:bg-white hover:text-[#183A1D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D69332]"><Settings size={18}/></Link>
  </>
  );
}
