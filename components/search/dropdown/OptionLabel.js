import { CheckIcon } from "@heroicons/react/20/solid";
import React from "react";

/** Le libelle d'une ligne et sa coche : le meme dans les trois selecteurs. */
export default function OptionLabel({ item, selected, active }) {
  return (
    <React.Fragment>
      <span
        className={`block truncate ${
          selected ? "font-medium text-white" : "font-normal"
        }`}
      >
        {item.name}
      </span>
      {selected ? (
        <span
          className={`absolute inset-y-0 right-0 flex items-center pl-3 pr-1 ${
            active ? "text-white" : "text-action"
          }`}
        >
          <CheckIcon className="h-5 w-5" aria-hidden="true" />
        </span>
      ) : null}
    </React.Fragment>
  );
}
