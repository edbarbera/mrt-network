import { plate } from "@/engine/palette";
export function Codes({ codes }: { codes: { code: string; color: string }[] }) {
  return (
    <span className="codes">
      {codes.map((c) => <span key={c.code} className="code" style={plate(c.color)}>{c.code}</span>)}
    </span>
  );
}
