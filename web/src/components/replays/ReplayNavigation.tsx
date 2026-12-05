import Link from "next/link";

const replays = [
    { id: "spica", href: "/sky-replays", label: "Spica graze" },
    { id: "jupiter", href: "/sky-replays/jupiter", label: "Jupiter through time" },
    { id: "galileo", href: "/sky-replays/galileo", label: "Galileo’s Jupiter" },
    { id: "halley", href: "/sky-replays/halley", label: "Halley’s Comet" },
] as const;

export function ReplayNavigation({ active }: { active: typeof replays[number]["id"] }) {
    return (
        <nav aria-label="Sky replays" className="flex flex-wrap gap-2 py-5 sm:py-6">
            {replays.map(({ id, href, label }) => (
                <Link
                    key={id}
                    href={href}
                    aria-current={id === active ? "page" : undefined}
                    className="rounded-full border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 hover:border-cyan-300/60 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 aria-[current=page]:border-cyan-300/60 aria-[current=page]:bg-cyan-950/70 aria-[current=page]:text-cyan-100"
                >
                    {label}
                </Link>
            ))}
        </nav>
    );
}
