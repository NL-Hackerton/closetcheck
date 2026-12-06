import { CheckApp } from "./check-app";

export const metadata = { title: "My closet · ClosetCheck" };

export default function CheckPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="font-serif text-3xl">Check a find against my closet</h1>
      <p className="mt-1 text-muted">Your photo and closet stay in this browser. Only the try-on images go to Clothsy AI.</p>
      <div className="mt-6">
        <CheckApp />
      </div>
    </div>
  );
}
