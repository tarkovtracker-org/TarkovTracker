<template>
  <svg
    aria-hidden="true"
    viewBox="0 0 224 146"
    class="pointer-events-none absolute inset-x-0 -top-1 w-full mask-b-from-75% print:hidden"
  >
    <defs>
      <linearGradient id="winter-sky" x2="0" y2="1">
        <stop stop-color="var(--color-slate-950)" />
        <stop offset=".55" stop-color="var(--color-sky-900)" />
        <stop offset="1" stop-color="var(--color-teal-200)" />
      </linearGradient>
      <g id="winter-pine">
        <path
          d="M0 0L-10 25L-5 23L-17 44L-9 41L-23 65L-14 62L-28 86Q0 78 28 86L14 62L23 65L9 41L17 44L5 23L10 25Z"
        />
        <path
          class="fill-sky-100/80"
          d="M0 0L-10 25L-2 17L4 21ZM-5 23L-17 44L-7 37L0 39ZM-9 41L-23 65L-11 58L-4 60ZM-14 62L-28 86L-14 76L-7 77Z"
        />
      </g>
      <g id="winter-grove" class="fill-slate-950">
        <use href="#winter-pine" transform="translate(47 70) scale(.68)" opacity=".55" />
        <use href="#winter-pine" transform="translate(9 60) scale(.85)" opacity=".8" />
        <use href="#winter-pine" transform="translate(29 42)" />
        <path
          class="stroke-amber-200/50"
          fill="none"
          d="M22 69q10 6 14 1M17 88q15 5 24-3M11 109q18 5 34-5"
        />
        <g class="fill-amber-200">
          <circle cx="28" cy="72" r="1.5" />
          <circle cx="20" cy="89" r="1.5" />
          <circle cx="37" cy="87" r="1.5" />
          <circle cx="26" cy="110" r="1.5" />
          <circle cx="44" cy="105" r="1.5" />
          <path d="M29 35l1.6 4.5H35l-3.6 3 1.4 4.5-3.8-2.7-3.8 2.7 1.4-4.5-3.6-3h4.4Z" />
        </g>
        <g class="fill-rose-400">
          <circle cx="35" cy="71" r="1.6" />
          <circle cx="28" cy="90" r="1.6" />
          <circle cx="14" cy="110" r="1.6" />
          <circle cx="36" cy="108" r="1.6" />
        </g>
      </g>
    </defs>
    <rect width="224" height="146" fill="url(#winter-sky)" />
    <path class="fill-teal-200/15" d="M0 15Q65 87 121 39T224 14V0Q169-6 101 35T0 0Z" />
    <path class="fill-sky-100" d="M188 10a10 10 0 1 0 12 14A12 12 0 0 1 188 10" />
    <path
      class="stroke-white/80"
      stroke-linecap="round"
      stroke-width="2"
      d="M9 9h0m9 17h0m13-10h0m15 21h0m14-27h0m14 15h0m-13 29h0m90-42h0m16 20h0m-12 18h0m61-39h0m-6 23h0m-30 23h0m32 2h0M6 49h0m76-44h0"
    />
    <path class="fill-sky-900" d="M0 101L34 82L60 96L100 75L190 102L224 70V146H0Z" />
    <circle cx="112" cy="75" r="37" class="fill-slate-950/65" />
    <use href="#winter-grove" />
    <use href="#winter-grove" transform="translate(224 12) scale(-1 .92)" />
    <path class="fill-slate-950" d="M0 117Q53 124 102 140Q151 120 224 115V146H0Z" />
    <path
      class="fill-sky-100/70"
      d="M0 115Q42 119 78 133Q28 121 0 123ZM224 112Q174 117 146 130Q190 120 224 121Z"
    />
  </svg>
</template>
