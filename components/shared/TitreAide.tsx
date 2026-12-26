import type { ReactNode } from "react";

/** Un titre et son petit « i », qui ne passe jamais seul a la ligne : il tient au dernier mot. */
export default function TitreAide({ titre, aide }: { titre: ReactNode; aide?: ReactNode }) {
  if (!aide || typeof titre !== "string") return <>{titre}{aide}</>;
  const i = titre.lastIndexOf(" ") + 1;
  return <>{titre.slice(0, i)}<span className="whitespace-nowrap">{titre.slice(i)}{aide}</span></>;
}
