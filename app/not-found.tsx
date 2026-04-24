import Image from "next/image";
import Link from "next/link";

export default function NotFound() {
  return (
    <main
      className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-16"
      style={{ background: "#f7f4ee" }}
    >
      <div className="pointer-events-none absolute inset-0 opacity-40">
        <div
          className="absolute -left-20 -top-20 h-72 w-72 rounded-full blur-3xl"
          style={{ background: "#e4ede7" }}
        />
        <div
          className="absolute -bottom-20 -right-20 h-72 w-72 rounded-full blur-3xl"
          style={{ background: "#efebe1" }}
        />
      </div>

      <section className="relative z-10 w-full max-w-2xl rounded-3xl border border-[#d8d1c2] bg-white/80 p-8 text-center shadow-lg backdrop-blur-sm md:p-12">
        <Image
          src="/uveraa-logo.png"
          alt="Uveraa logo"
          width={188}
          height={56}
          className="mx-auto mb-8 h-10 w-auto"
          priority
        />

        <p
          className="mb-3 text-sm font-semibold uppercase tracking-[0.2em]"
          style={{ color: "#6b7f71" }}
        >
          Error 404
        </p>
        <h1 className="mb-4 text-3xl font-extrabold text-slate-900 md:text-5xl">
          Page Not Found
        </h1>
        <p className="mx-auto mb-10 max-w-xl text-base text-slate-600 md:text-lg">
          The page you are looking for does not exist or may have been moved.
          Continue your health journey from the home page.
        </p>

        <div className="flex items-center justify-center">
          <Link
            href="/"
            className="w-full rounded-full px-6 py-3 text-center text-sm font-semibold text-white shadow-md transition-all hover:-translate-y-0.5 sm:w-auto"
            style={{ background: "#1e4a30" }}
          >
            Go to Home
          </Link>
        </div>
      </section>
    </main>
  );
}
