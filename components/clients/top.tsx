import Link from "next/link";

/** Title and the two pages of this section, in one line. */
export function ClientsTop({ here, about }: { here: "clients" | "said"; about: string }) {
  return <header className="cl-top"><div><h1>{here === "clients" ? "Clients" : "What clients said"}</h1><p>{about}</p></div><nav aria-label="Clients pages"><Link href="/clients" aria-current={here === "clients" ? "page" : undefined}>Clients</Link><Link href="/portal" aria-current={here === "said" ? "page" : undefined}>What they said</Link></nav></header>;
}
