import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import {
  MapPin, Search, Star, Check, ShoppingBag, Clock, Bike, UtensilsCrossed,
  ArrowRight, ShieldCheck,
} from "lucide-react";
import { Button } from "../components/ui/button";
import Footer from "../components/common/Footer";
import { categories } from "../assets/category";
import Appetizers from "../assets/Appetizers.jpg";
import InjeraWot from "../assets/categories/injera_wot.jpg";
import Pasta from "../assets/categories/pasta.png";
import Desserts from "../assets/categories/dessert.jpeg";

// forkly brand palette
const INK = "#0E3B2E";      // deep green, headings and primary buttons
const CORAL = "#E8613C";    // accent, calls to action
const CREAM = "#FDFBF7";    // page background

const LandingPage = () => {
  const navigate = useNavigate();
  const { userData } = useSelector((state) => state.user);

  // Every call to action used to send people to /signin, but that route
  // redirects an already-signed-in visitor to /home - so an owner who came
  // back to the landing page and pressed "Sign in" landed on the owner
  // dashboard instead. Signed in, the buttons go straight where the person
  // actually wants to be.
  const enter = () => navigate(userData ? "/home" : "/signin");
  const signedIn = Boolean(userData);

  const popularDishes = [
    { name: "Doro Wat", shop: "Addis Kitchen", price: "Br 480", image: InjeraWot, rating: 4.8, time: "25–35 min" },
    { name: "Truffle tagliatelle", shop: "Pasta Paradiso", price: "Br 610", image: Pasta, rating: 4.7, time: "20–30 min" },
    { name: "Mixed appetizers", shop: "Sheger Grill", price: "Br 450", image: Appetizers, rating: 4.9, time: "15–25 min" },
    { name: "Honey cake", shop: "Enat Bakery", price: "Br 420", image: Desserts, rating: 4.6, time: "20–30 min" },
  ];

  const steps = [
    { icon: Search, title: "Find your place", text: "Browse restaurants near you, filtered by what you feel like eating." },
    { icon: ShoppingBag, title: "Order in a tap", text: "Build a cart across several kitchens and pay on delivery." },
    { icon: Bike, title: "Watch it arrive", text: "Follow your rider on the map with a live arrival estimate." },
  ];

  const diners = [
    { initial: "A", tone: "bg-[#E8613C]" },
    { initial: "M", tone: "bg-[#0E3B2E]" },
    { initial: "S", tone: "bg-[#D9A441]" },
  ];

  return (
    <div className="w-full min-h-screen overflow-x-hidden font-sans" style={{ backgroundColor: CREAM }}>
      {/* ---------------- Navigation ---------------- */}
      <header className="sticky top-0 z-50 w-full bg-[#FDFBF7]/90 backdrop-blur-md border-b border-black/5">
        <nav className="container mx-auto px-5 h-20 flex items-center justify-between">
          <img src="/logo.svg" alt="forkly" className="h-9 w-auto" />

          <div className="hidden md:flex items-center gap-10 text-[15px] font-medium">
            <a href="#home" className="relative text-[#0E3B2E] after:absolute after:-bottom-7 after:left-0 after:h-[3px] after:w-full after:bg-[#E8613C] after:content-['']">Home</a>
            <a href="#restaurants" className="text-slate-500 hover:text-[#0E3B2E] transition-colors">Restaurants</a>
            <a href="#how" className="text-slate-500 hover:text-[#0E3B2E] transition-colors">How it works</a>
          </div>

          <div className="flex items-center gap-3">
            <button
              aria-label="Cart"
              onClick={enter}
              className="grid place-items-center size-10 rounded-full border border-black/10 text-[#0E3B2E] hover:bg-black/5 transition-colors"
            >
              <ShoppingBag size={18} />
            </button>
            <Button
              onClick={enter}
              className="rounded-full px-6 h-10 bg-[#0E3B2E] hover:bg-[#15523f] text-white font-semibold"
            >
              {signedIn ? "Go to app" : "Sign in"}
            </Button>
          </div>
        </nav>
      </header>

      {/* ---------------- Hero ---------------- */}
      <section id="home" className="container mx-auto px-5 pt-12 pb-20 md:pt-20 md:pb-28">
        <div className="grid lg:grid-cols-2 gap-14 lg:gap-10 items-center">
          {/* copy */}
          <div>
            <p className="text-[#E8613C] font-bold tracking-[0.18em] text-xs uppercase">
              Fresh food. Fast delivery.
            </p>

            <h1 className="mt-5 text-5xl md:text-[64px] leading-[1.05] font-extrabold tracking-tight text-[#0E3B2E]">
              Good food,
              <br />
              <span className="text-[#E8613C]">right to you.</span>
            </h1>

            <p className="mt-6 text-slate-500 text-lg max-w-md leading-relaxed">
              Discover your neighbourhood favourites and get them delivered
              warm, fresh and right on time.
            </p>

            {/* search */}
            <div className="mt-9 bg-white rounded-2xl shadow-[0_10px_40px_-12px_rgba(14,59,46,0.18)] p-2 flex items-center gap-2 max-w-xl">
              <div className="flex items-center gap-2 pl-3 flex-1 min-w-0">
                <MapPin size={18} className="text-[#E8613C] shrink-0" />
                <input
                  type="text"
                  placeholder="Search restaurants or cuisines"
                  onFocus={enter}
                  className="w-full bg-transparent outline-none text-[15px] text-[#0E3B2E] placeholder:text-slate-400 py-3"
                />
              </div>
              <Button
                onClick={enter}
                className="rounded-xl h-12 px-6 bg-[#E8613C] hover:bg-[#d2502c] text-white font-semibold shrink-0"
              >
                <Search size={16} className="mr-1" /> Search
              </Button>
            </div>

            {/* social proof */}
            <div className="mt-7 flex items-center gap-3">
              <div className="flex -space-x-2">
                {diners.map((d) => (
                  <span
                    key={d.initial}
                    className={`${d.tone} grid place-items-center size-9 rounded-full ring-[3px] ring-[#FDFBF7] text-white text-[13px] font-bold`}
                  >
                    {d.initial}
                  </span>
                ))}
              </div>
              <p className="text-sm text-slate-500">
                <span className="font-bold text-[#0E3B2E]">4.9</span> from 12k+ happy diners
              </p>
            </div>
          </div>

          {/* imagery */}
          <div className="relative flex justify-center lg:justify-end">
            <div className="relative">
              <div className="absolute -inset-6 rounded-full bg-[#E8613C]/5" aria-hidden="true" />
              <img
                src={Appetizers}
                alt="A freshly prepared meal"
                className="relative size-[300px] md:size-[440px] rounded-full object-cover shadow-[0_30px_80px_-30px_rgba(14,59,46,0.45)]"
              />

              {/* floating: delivery time */}
              <div className="absolute -left-4 md:-left-12 top-10 bg-white rounded-2xl shadow-lg px-4 py-3 flex items-center gap-3">
                <span className="grid place-items-center size-8 rounded-full bg-[#0E3B2E]">
                  <Check size={16} className="text-white" />
                </span>
                <div className="leading-tight">
                  <p className="text-[13px] font-bold text-[#0E3B2E]">Fast delivery</p>
                  <p className="text-[11px] text-slate-400">Average 28 min</p>
                </div>
              </div>

              {/* floating: restaurant chip */}
              <div className="absolute -bottom-3 -left-2 md:left-0 bg-white rounded-2xl shadow-lg p-2 pr-4 flex items-center gap-3">
                <img src={InjeraWot} alt="" className="size-11 rounded-xl object-cover" />
                <div className="leading-tight">
                  <p className="text-[13px] font-bold text-[#0E3B2E]">Addis Kitchen</p>
                  <p className="text-[11px] text-slate-400 flex items-center gap-1">
                    <Star size={10} className="fill-[#E8613C] text-[#E8613C]" /> 4.9 · 25–35 min
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- Categories ---------------- */}
      <section id="restaurants" className="container mx-auto px-5 pb-20">
        <p className="text-[#E8613C] font-bold tracking-[0.18em] text-xs uppercase">Browse</p>
        <h2 className="mt-2 text-3xl md:text-4xl font-extrabold tracking-tight text-[#0E3B2E]">
          What are you craving?
        </h2>

        <div className="mt-8 flex gap-4 overflow-x-auto pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {categories.slice(1, 13).map((c) => (
            <button
              key={c.category}
              onClick={enter}
              className="shrink-0 w-[132px] text-left group"
            >
              <div className="h-[104px] w-full rounded-2xl overflow-hidden bg-white shadow-sm">
                <img
                  src={c.image}
                  alt={c.category}
                  className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
              </div>
              <p className="mt-2.5 text-sm font-semibold text-[#0E3B2E]">{c.category}</p>
            </button>
          ))}
        </div>
      </section>

      {/* ---------------- Popular picks ---------------- */}
      <section className="container mx-auto px-5 pb-20">
        <div className="flex items-end justify-between gap-6">
          <div>
            <p className="text-[#E8613C] font-bold tracking-[0.18em] text-xs uppercase">Menu</p>
            <h2 className="mt-2 text-3xl md:text-4xl font-extrabold tracking-tight text-[#0E3B2E]">
              Popular picks
            </h2>
          </div>
          <button
            onClick={enter}
            className="hidden sm:flex items-center gap-1.5 text-sm font-semibold text-[#0E3B2E] hover:text-[#E8613C] transition-colors"
          >
            See all <ArrowRight size={15} />
          </button>
        </div>

        <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {popularDishes.map((d) => (
            <article key={d.name} className="bg-white rounded-2xl overflow-hidden shadow-sm hover:shadow-xl transition-shadow">
              <img src={d.image} alt={d.name} className="h-44 w-full object-cover" />
              <div className="p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#E8613C]">{d.shop}</p>
                <h3 className="mt-1 font-bold text-[#0E3B2E]">{d.name}</h3>
                <div className="mt-1.5 flex items-center gap-3 text-xs text-slate-400">
                  <span className="flex items-center gap-1">
                    <Star size={11} className="fill-[#E8613C] text-[#E8613C]" /> {d.rating}
                  </span>
                  <span className="flex items-center gap-1"><Clock size={11} /> {d.time}</span>
                </div>
                <div className="mt-4 flex items-center justify-between">
                  <span className="font-extrabold text-[#0E3B2E]">{d.price}</span>
                  <button
                    onClick={enter}
                    aria-label={`Add ${d.name}`}
                    className="grid place-items-center size-9 rounded-full bg-[#0E3B2E] text-white hover:bg-[#15523f] transition-colors text-xl leading-none pb-0.5"
                  >
                    +
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* ---------------- How it works ---------------- */}
      <section id="how" className="container mx-auto px-5 pb-20">
        <div className="rounded-[28px] bg-[#0E3B2E] px-6 py-14 md:px-14 text-white">
          <p className="text-[#E8A23C] font-bold tracking-[0.18em] text-xs uppercase">How it works</p>
          <h2 className="mt-2 text-3xl md:text-4xl font-extrabold tracking-tight max-w-lg">
            From the kitchen to your door, in three steps.
          </h2>

          <div className="mt-11 grid md:grid-cols-3 gap-10">
            {steps.map((s, i) => (
              <div key={s.title}>
                <div className="flex items-center gap-3">
                  <span className="grid place-items-center size-11 rounded-full bg-white/10">
                    <s.icon size={20} className="text-[#E8613C]" />
                  </span>
                  <span className="text-white/30 font-extrabold text-2xl">0{i + 1}</span>
                </div>
                <h3 className="mt-4 font-bold text-lg">{s.title}</h3>
                <p className="mt-2 text-white/60 leading-relaxed text-[15px]">{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- Trust strip ---------------- */}
      <section className="container mx-auto px-5 pb-20">
        <div className="grid sm:grid-cols-3 gap-5">
          {[
            { icon: Clock, title: "On time, or we tell you", text: "Live tracking with a real road-distance estimate, not a guess." },
            { icon: UtensilsCrossed, title: "Order across kitchens", text: "One cart, several restaurants, one delivery." },
            { icon: ShieldCheck, title: "Handed over safely", text: "A one-time code confirms the handoff is yours." },
          ].map((f) => (
            <div key={f.title} className="bg-white rounded-2xl p-6 shadow-sm">
              <span className="grid place-items-center size-11 rounded-full bg-[#E8613C]/10">
                <f.icon size={20} className="text-[#E8613C]" />
              </span>
              <h3 className="mt-4 font-bold text-[#0E3B2E]">{f.title}</h3>
              <p className="mt-1.5 text-slate-500 text-[15px] leading-relaxed">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ---------------- Call to action ---------------- */}
      <section className="container mx-auto px-5 pb-24">
        <div className="rounded-[28px] bg-[#E8613C] px-6 py-14 md:px-14 text-center text-white">
          <h2 className="text-3xl md:text-4xl font-extrabold tracking-tight">Hungry yet?</h2>
          <p className="mt-3 text-white/85 max-w-md mx-auto">
            Create an account and order from kitchens near you in a couple of minutes.
          </p>
          <div className="mt-8 flex flex-wrap gap-3 justify-center">
            <Button
              onClick={() => navigate(signedIn ? "/home" : "/signup")}
              className="rounded-full h-12 px-8 bg-white text-[#0E3B2E] hover:bg-white/90 font-bold"
            >
              Create an account
            </Button>
            <Button
              onClick={enter}
              variant="outline"
              className="rounded-full h-12 px-8 bg-transparent border-white/60 text-white hover:bg-white/10 hover:text-white font-bold"
            >
              Sign in
            </Button>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
};

export default LandingPage;
