/** La forme des lignes de la semaine, en attendant l'heure du visiteur ou la page (RouteSkeleton). */
export default function RangsOs() {
  return (
    <div className="as-pg-frise animate-pulse" aria-hidden>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="as-pg-rang">
          <b className="as-pg-h" />
          <div className="as-pg-carte">
            <span className="as-pg-affiche" />
            <span className="as-pg-ban" />
          </div>
        </div>
      ))}
    </div>
  );
}
