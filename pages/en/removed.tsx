import { Navbar } from "@/components/shared/NavBar";
import Link from "next/link";
import { useState } from "react";
import { useTranslation } from "react-i18next";

export default function RemovedPage() {
  const { t } = useTranslation();
  const [readMore, setReadMore] = useState(false);

  return (
    <>
      <Navbar />
      <div className="flex flex-col items-center justify-center h-dvh max-lg:min-h-[100dvh] max-lg:pb-[72px] max-lg:pt-20 font-karla">
        <div className="flex-col flex-center container space-y-2">
          <div className="h-24 w-24 lg:h-32 lg:w-32 text-white">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
              <path
                fill="currentColor"
                d="m955.7 856l-416-720c-6.2-10.7-16.9-16-27.7-16s-21.6 5.3-27.7 16l-416 720C56 877.4 71.4 904 96 904h832c24.6 0 40-26.6 27.7-48M480 416c0-4.4 3.6-8 8-8h48c4.4 0 8 3.6 8 8v184c0 4.4-3.6 8-8 8h-48c-4.4 0-8-3.6-8-8zm32 352a48.01 48.01 0 0 1 0-96a48.01 48.01 0 0 1 0 96"
              ></path>
            </svg>
          </div>
          <div className="font-karla font-bold lg:text-3xl text-center">
            {t("removed.title")}
          </div>
          <p
            role="button"
            tabIndex={0}
            className="hover:text-action text-zinc-500 cursor-pointer max-lg:py-3"
            onClick={() => {
              setReadMore((prev) => !prev);
            }}
          >
            {t("removed.why")}
          </p>
          <p
            className={`opacity-0 ${
              readMore ? "opacity-100" : "max-lg:hidden"
            } transition-all duration-200 p-2 bg-secondary rounded-md font-roboto text-sm lg:text-base text-zinc-300`}
          >
            {t("removed.explanation")}
          </p>
          <Link href="/en" className="flex min-h-[48px] items-center rounded-xl bg-action px-6 font-bold text-white lg:hidden">
            {t("common.backHome")}
          </Link>
        </div>
      </div>
    </>
  );
}
