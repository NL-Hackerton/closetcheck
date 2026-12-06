import Link from "next/link";
import { DemoPanel } from "@/components/demo-panel";

export default function Home() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-12">
      <section className="max-w-3xl">
        <p className="text-sm font-medium text-accent">For secondhand shoppers · Styling &amp; Wardrobe track</p>
        <h1 className="mt-2 font-serif text-4xl leading-tight sm:text-5xl">
          Before you buy that thrift find, see it with the clothes you already own.
        </h1>
        <p className="mt-4 text-lg text-muted">
          ClosetCheck tries the listing on you <em>together with your own pieces</em>, counts the outfits it actually adds,
          spots look-alikes you already have, and tells you Buy, Think twice, Skip — or Hold when the photo can&apos;t be trusted.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <a href="#demo" className="rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-white">
            Try the 3-second demo
          </a>
          <Link href="/check" className="rounded-full border border-ink px-5 py-2.5 text-sm font-semibold">
            Use my own closet
          </Link>
        </div>
      </section>

      <section id="demo" className="mt-12 scroll-mt-20" aria-label="Demo">
        <DemoPanel />
      </section>
    </div>
  );
}
