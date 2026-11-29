import Link from "next/link";
import { Orbit } from "lucide-react";
export function Brand({ compact = false }: { compact?: boolean }) { return <Link href="/" className="brand"><span className="brand-mark"><Orbit size={21}/></span>{!compact && <span className="brand-word">STAR<span>NEX</span></span>}</Link>; }
