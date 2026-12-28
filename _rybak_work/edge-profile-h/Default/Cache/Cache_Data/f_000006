/* Улов — векторная графика: иконки, силуэты рыб, приманки и сезонные иллюстрации. */
(function () {
  'use strict';

  const ICONS = {
    'arrow-right': '<path d="M4.5 12h15M13 5.5l6.5 6.5L13 18.5"/>',
    'arrow-left': '<path d="M19.5 12h-15M11 5.5 4.5 12 11 18.5"/>',
    'arrow-up-right': '<path d="M7 17 17 7M7.8 7H17v9.2"/>',
    'arrow-down': '<path d="M12 4.5v15M5.5 13 12 19.5 18.5 13"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    'chevron-right': '<path d="m9 6 6 6-6 6"/>',
    search: '<circle cx="10.8" cy="10.8" r="6.6"/><path d="m15.7 15.7 4.8 4.8"/>',
    sun: '<circle cx="12" cy="12" r="4.1"/><path d="M12 2.6v2.3M12 19.1v2.3M2.6 12h2.3M19.1 12h2.3M5.3 5.3l1.7 1.7M17 17l1.7 1.7M18.7 5.3 17 7M7 17l-1.7 1.7"/>',
    snow: '<path d="M12 2.8v18.4M3.9 7.4l16.2 9.2M20.1 7.4 3.9 16.6M8.8 4.7 12 7.9l3.2-3.2M8.8 19.3 12 16.1l3.2 3.2M3.4 10.3l2.9 1.7-.1-3.4M20.6 13.7l-2.9-1.7.1 3.4M3.4 13.7l2.9-1.7-.1 3.4M20.6 10.3l-2.9 1.7.1-3.4"/>',
    fish: '<path d="M3.3 12c2.8-4.1 8.1-5.6 12.5-3 1.4-.8 2.7-2 3.9-3.7-.2 2.2-.2 4.5-.2 6.7 0 2.2 0 4.5.2 6.7-1.2-1.7-2.5-2.8-3.9-3.7-4.4 2.6-9.7 1.1-12.5-3Z"/><circle cx="7.7" cy="10.9" r=".9" fill="currentColor" stroke="none"/>',
    pin: '<path d="M19 10.2c0 5-7 11-7 11s-7-6-7-11a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.6"/>',
    compass: '<circle cx="12" cy="12" r="8.7"/><path d="m15.6 8.4-2 5.2-5.2 2 2-5.2 5.2-2Z"/>',
    book: '<path d="M4 4.5h5.2A2.8 2.8 0 0 1 12 7.3v12a2.4 2.4 0 0 0-2.4-2.4H4V4.5ZM20 4.5h-5.2A2.8 2.8 0 0 0 12 7.3v12a2.4 2.4 0 0 1 2.4-2.4H20V4.5Z"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M8 2.8v4.4M16 2.8v4.4M3.5 10h17"/>',
    pot: '<path d="M4 9.5h16v7a3.5 3.5 0 0 1-3.5 3.5h-9A3.5 3.5 0 0 1 4 16.5v-7ZM2.8 9.5h18.4M8 5.5c0-1.4 1.2-1.7 1.2-3M12 5.5c0-1.4 1.2-1.7 1.2-3M16 5.5c0-1.4 1.2-1.7 1.2-3"/>',
    check: '<path d="m4.5 12.5 4.6 4.6L19.5 6.7"/>',
    bookmark: '<path d="M6.5 3.5h11v17l-5.5-3.7-5.5 3.7v-17Z"/>',
    close: '<path d="M5.5 5.5l13 13M18.5 5.5l-13 13"/>',
    plus: '<path d="M12 4.5v15M4.5 12h15"/>',
    minus: '<path d="M4.5 12h15"/>',
    target: '<circle cx="12" cy="12" r="8.4"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/>',
    wind: '<path d="M3.5 8.4h10.8a2.7 2.7 0 1 0-2.7-2.7M3.5 12h16.2a2.8 2.8 0 1 1-2.8 2.8M3.5 15.6h7.2"/>',
    clock: '<circle cx="12" cy="12" r="8.7"/><path d="M12 6.8V12l3.4 2.1"/>',
    map: '<path d="m3.5 5.7 5.4-2 6.2 2.1 5.4-2v14.5l-5.4 2-6.2-2.1-5.4 2V5.7ZM8.9 3.7v14.5M15.1 5.8v14.5"/>',
    shield: '<path d="M12 2.7 20 6v5.6c0 4.8-3.2 8-8 9.7-4.8-1.7-8-4.9-8-9.7V6l8-3.3Z"/><path d="m8.6 11.7 2.3 2.3 4.5-4.6"/>',
    alert: '<path d="M10.4 4.1 2.8 17.3A1.8 1.8 0 0 0 4.4 20h15.2a1.8 1.8 0 0 0 1.6-2.7L13.6 4.1a1.8 1.8 0 0 0-3.2 0Z"/><path d="M12 9v4.8M12 16.7v.2"/>',
    notebook: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M9 3v18M5 8h4M5 12h4M5 16h4"/>',
    download: '<path d="M12 3.5v12M7.2 10.8 12 15.6l4.8-4.8M4 19.8h16"/>',
    upload: '<path d="M12 16V4M7.2 8.7 12 4l4.8 4.7M4 20h16"/>',
    trash: '<path d="M4.5 6.8h15M9.4 6.8V4.4h5.2v2.4M6.7 6.8l.9 13c.1 1 .9 1.7 1.9 1.7h5c1 0 1.8-.7 1.9-1.7l.9-13M10.2 10.5v6.8M13.8 10.5v6.8"/>',
    edit: '<path d="M4 20h4.4L19.8 8.6l-4.4-4.4L4 15.6V20ZM13.7 5.9l4.4 4.4"/>',
    print: '<path d="M7 8V3.5h10V8M7 17.5H4.5A1.5 1.5 0 0 1 3 16V9.5A1.5 1.5 0 0 1 4.5 8h15A1.5 1.5 0 0 1 21 9.5V16a1.5 1.5 0 0 1-1.5 1.5H17"/><rect x="7" y="14" width="10" height="6.5" rx="1"/>',
    filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
    flame: '<path d="M12.2 2.8c.7 3.7-2.2 5.2-2.2 8.4 0 1.4.8 2.5 2 2.5 1.7 0 2.4-1.9 2-4.2 2.7 2.1 4.4 4.7 4.4 7.7a6.4 6.4 0 0 1-12.8 0c0-3.6 2.2-5.9 4.6-8.3 1-.9 1.7-3.2 2-6.1Z"/>',
    leaf: '<path d="M20.5 3.5C11 3.3 5 7.6 5 13.7c0 2.2.8 4.1 2.2 5.5 3.7-5 7.5-7.2 11-8.7-4.1 2.3-8.2 5.4-11 9.5M4 20.5c1.3-3.5 3.5-6.2 6.5-8.5"/>',
    route: '<circle cx="6" cy="18.5" r="2.3"/><circle cx="18" cy="5.5" r="2.3"/><path d="M8.4 18.5h5.4a3.2 3.2 0 0 0 0-6.4h-3a3.2 3.2 0 0 1 0-6.4h4.9"/>',
    ruler: '<path d="M3.8 15.1 15.1 3.8a1.7 1.7 0 0 1 2.4 0l2.7 2.7a1.7 1.7 0 0 1 0 2.4L8.9 20.2a1.7 1.7 0 0 1-2.4 0l-2.7-2.7a1.7 1.7 0 0 1 0-2.4ZM7.2 11.7l2.1 2.1M10.5 8.4l2.1 2.1M13.8 5.1l2.1 2.1"/>',
    weight: '<path d="M8 8.5a4 4 0 1 1 8 0M6.5 8.5h11l1.6 10.5H4.9L6.5 8.5Z"/>',
    thermometer: '<path d="M10 14.3V5.2a2 2 0 1 1 4 0v9.1a4 4 0 1 1-4 0Z"/><path d="M12 9v7"/>',
    drop: '<path d="M12 3.2S5.8 9.7 5.8 14.6a6.2 6.2 0 0 0 12.4 0C18.2 9.7 12 3.2 12 3.2Z"/>',
    share: '<circle cx="18" cy="5.2" r="2.4"/><circle cx="6" cy="12" r="2.4"/><circle cx="18" cy="18.8" r="2.4"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/>',
    refresh: '<path d="M20 7.5V3.8l-2.7 2.7A8.4 8.4 0 1 0 20.4 14M20 3.8v3.7h-3.7"/>',
    star: '<path d="m12 3.5 2.6 5.6 6.1.8-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6L3.3 9.9l6.1-.8L12 3.5Z"/>',
    spark: '<path d="M12 2.5c.6 5.3 2.7 7.4 8 8-5.3.6-7.4 2.7-8 8-.6-5.3-2.7-7.4-8-8 5.3-.6 7.4-2.7 8-8Z"/>',
    info: '<circle cx="12" cy="12" r="8.7"/><path d="M12 10.6v5.7M12 7.5v.2"/>',
    car: '<path d="M3.7 14.5 5 9.2a1.6 1.6 0 0 1 1.6-1.2h7.2l2.7-2.7a1 1 0 0 1 1.7.7V8h.7A1.6 1.6 0 0 1 20.5 9.6l.6 4.9M3.7 14.5h17.4M5.2 14.5l-.9 3.2M18.3 14.5l.9 3.2M7.2 14.5a1.9 1.9 0 1 0 3.8 0M13.2 14.5a1.9 1.9 0 1 0 3.8 0M10.8 8v4.2"/>',
    fire: '<path d="M12.2 2.8c.7 3.7-2.2 5.2-2.2 8.4 0 1.4.8 2.5 2 2.5 1.7 0 2.4-1.9 2-4.2 2.7 2.1 4.4 4.7 4.4 7.7a6.4 6.4 0 0 1-12.8 0c0-3.6 2.2-5.9 4.6-8.3 1-.9 1.7-3.2 2-6.1Z"/>',
    layers: '<path d="m12 3.5 9 4.7-9 4.7-9-4.7 9-4.7ZM3.4 12.2 12 16.7l8.6-4.5M3.4 16 12 20.5l8.6-4.5"/>',
    hook: '<path d="M15.5 3.2v9.2a5.4 5.4 0 1 1-10.8 0V9.8M10.2 9.8h5.3"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>'
  };

  function icon(name, cls) {
    const paths = ICONS[name] || ICONS.info;
    return '<svg class="ico' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + paths + '</svg>';
  }

  /* ============ Силуэты рыб (условные, декоративные) ============ */
  const FISH = {
    perch: function () {
      return [
        '<path class="fish-fin" d="M250 75C263 53 281 37 300 29C293 53 293 97 300 121C281 113 263 97 250 75Z"/>',
        '<path class="fish-fin" d="M101 40 104 21 112 37 118 19 125 36 132 18 138 35 145 21 150 37 157 26 161 39Z"/>',
        '<path class="fish-fin" d="M171 41C182 25 203 22 215 34C205 37 197 43 192 50Z"/>',
        '<path class="fish-fin" d="M168 111 181 128 194 111Z"/>',
        '<path class="fish-fin" d="M107 116C101 127 94 133 86 135C93 126 97 119 101 111Z"/>',
        '<path class="fish-body" d="M24 78C35 54 66 34 114 31C160 28 205 42 240 62C246 66 251 70 256 74C251 78 246 82 240 86C205 107 160 121 114 118C66 115 35 102 24 78Z"/>',
        '<path class="fish-fin" d="M89 87C106 90 119 100 122 113C107 108 94 103 82 101Z"/>',
        '<path class="fish-stripe" d="M96 45C85 64 85 92 94 110"/>',
        '<path class="fish-stripe" d="M119 37C106 60 105 95 116 117"/>',
        '<path class="fish-stripe" d="M143 34C132 58 131 97 142 119"/>',
        '<path class="fish-stripe" d="M167 37C158 58 157 94 167 116"/>',
        '<path class="fish-stripe" d="M191 45C183 62 182 93 190 111"/>',
        '<circle class="fish-eye" cx="53" cy="69" r="5.4"/><circle class="fish-pupil" cx="51.7" cy="69" r="2.2"/><circle cx="51" cy="67.6" r="1" fill="var(--fish-tint)"/>',
        '<path class="fish-line" d="M24 78C33 83 42 83 49 80M78 41C70 59 69 97 80 111"/>'
      ].join('');
    },
    pike: function () {
      return [
        '<path class="fish-fin" d="M262 75C277 53 295 38 312 30C303 54 303 96 312 121C295 112 277 97 262 75Z"/>',
        '<path class="fish-fin" d="M188 51C200 37 220 32 236 38C224 43 213 51 205 57Z"/>',
        '<path class="fish-fin" d="M190 98C204 113 224 116 240 106C224 104 212 97 204 91Z"/>',
        '<path class="fish-body" d="M12 77C28 74 41 68 57 62C95 47 148 42 199 49C231 53 252 62 270 73C252 84 232 94 200 100C151 107 97 102 58 88C40 82 25 81 12 77Z"/>',
        '<path class="fish-fin" d="M92 86C110 89 122 99 123 112C111 105 99 101 86 99Z"/>',
        '<path class="fish-stripe" d="M104 52C98 65 98 82 105 95"/>',
        '<path class="fish-stripe" d="M132 46C125 61 125 82 132 98"/>',
        '<path class="fish-stripe" d="M160 44C153 60 153 83 160 99"/>',
        '<path class="fish-stripe" d="M188 46C181 61 181 82 188 95"/>',
        '<circle class="fish-spot" cx="112" cy="66" r="3.2"/><circle class="fish-spot" cx="143" cy="59" r="2.6"/><circle class="fish-spot" cx="172" cy="62" r="3.4"/><circle class="fish-spot" cx="201" cy="68" r="2.7"/><circle class="fish-spot" cx="226" cy="73" r="2.3"/><circle class="fish-spot" cx="126" cy="84" r="3"/><circle class="fish-spot" cx="156" cy="80" r="3.2"/><circle class="fish-spot" cx="186" cy="84" r="2.8"/><circle class="fish-spot" cx="214" cy="83" r="2.1"/><circle class="fish-spot" cx="137" cy="72" r="2.1"/><circle class="fish-spot" cx="169" cy="73" r="2.4"/>',
        '<circle class="fish-eye" cx="48" cy="67" r="4.4"/><circle class="fish-pupil" cx="47" cy="67" r="1.9"/>',
        '<path class="fish-line" d="M12 77C29 78 46 82 62 84M78 49C70 64 70 82 78 97"/>'
      ].join('');
    },
    zander: function () {
      return [
        '<path class="fish-fin" d="M258 76C271 54 288 39 305 31C297 55 297 97 305 121C288 113 271 97 258 76Z"/>',
        '<path class="fish-fin" d="M96 40 102 21 110 37 116 19 124 36 131 20 137 35 144 24 148 39Z"/>',
        '<path class="fish-fin" d="M158 35C172 19 193 25 203 42Z"/>',
        '<path class="fish-fin" d="M165 110 178 127 191 111Z"/>',
        '<path class="fish-body" d="M22 76C38 59 69 43 112 37C162 30 210 44 244 65C250 69 255 72 262 76C255 80 250 83 244 86C210 107 162 120 112 113C69 107 38 92 22 76Z"/>',
        '<path class="fish-fin" d="M82 87C98 89 112 98 115 111C102 106 90 102 78 101Z"/>',
        '<path class="fish-stripe" d="M95 43C85 61 85 96 95 112"/>',
        '<path class="fish-stripe" d="M122 37C111 59 111 96 122 115"/>',
        '<path class="fish-stripe" d="M149 35C139 58 138 96 149 116"/>',
        '<path class="fish-stripe" d="M176 39C167 59 166 93 176 112"/>',
        '<path class="fish-stripe" d="M202 49C194 64 194 91 202 106"/>',
        '<circle class="fish-eye" cx="49" cy="68" r="4.8"/><circle class="fish-pupil" cx="48" cy="68" r="2"/>',
        '<path class="fish-line" d="M22 76C32 81 43 82 52 79M72 43C64 59 64 94 72 110"/>'
      ].join('');
    },
    bream: function () {
      return [
        '<path class="fish-fin" d="M269 76C281 54 297 38 312 30C304 54 304 98 312 121C297 113 281 96 269 76Z"/>',
        '<path class="fish-fin" d="M95 24C120 9 160 9 184 28C157 29 125 30 102 40Z"/>',
        '<path class="fish-fin" d="M150 121C176 139 218 136 249 109C226 115 186 119 158 112Z"/>',
        '<path class="fish-body" d="M35 77C43 53 74 23 125 21C180 19 230 41 258 68C263 72 268 75 274 76C268 78 263 80 258 84C230 108 180 129 125 128C74 126 43 101 35 77Z"/>',
        '<path class="fish-fin" d="M98 119C92 131 85 138 76 140C84 131 89 124 92 115Z"/>',
        '<path class="fish-fin" d="M82 83C98 86 111 95 113 106C100 100 89 97 76 96Z"/>',
        '<path class="fish-line" d="M84 28C76 50 76 105 86 124M35 79C45 84 54 84 61 81M94 76C135 69 190 69 250 77"/>',
        '<circle class="fish-eye" cx="55" cy="68" r="4.8"/><circle class="fish-pupil" cx="54" cy="68" r="2.1"/>'
      ].join('');
    },
    roach: function () {
      return [
        '<path class="fish-fin" d="M259 76C272 54 288 39 305 31C297 55 297 97 305 121C288 113 272 97 259 76Z"/>',
        '<path class="fish-fin" d="M126 39C139 22 155 25 162 44Z"/>',
        '<path class="fish-fin" d="M167 104C179 119 196 118 205 108C194 106 183 100 177 96Z"/>',
        '<path class="fish-body" d="M28 76C37 54 68 37 112 35C158 33 207 47 244 67C250 71 255 74 262 76C255 78 250 81 244 85C207 104 158 118 112 117C68 116 37 98 28 76Z"/>',
        '<path class="fish-fin" d="M107 113C99 124 93 130 85 132C93 123 97 117 100 110Z"/>',
        '<path class="fish-fin" d="M79 85C95 87 107 95 110 105C97 100 87 98 75 98Z"/>',
        '<path class="fish-line" d="M78 42C70 58 70 94 79 110M28 77C37 81 46 81 53 79M88 75C132 70 188 70 246 77"/>',
        '<circle class="fish-eye" cx="53" cy="68" r="4.9"/><circle class="fish-pupil" cx="52" cy="68" r="2.2"/>'
      ].join('');
    },
    crucian: function () {
      return [
        '<path class="fish-fin" d="M253 77C264 53 281 34 298 28C291 52 292 102 300 125C282 118 265 101 253 77Z"/>',
        '<path class="fish-fin" d="M102 28C130 13 171 14 197 31C168 30 132 32 107 42Z"/>',
        '<path class="fish-fin" d="M148 118C171 131 200 129 222 111C202 114 176 115 156 110Z"/>',
        '<path class="fish-body" d="M37 78C41 49 74 23 124 21C177 19 223 41 249 68C254 72 259 75 266 77C259 79 254 82 249 86C223 112 177 130 124 128C74 126 41 106 37 78Z"/>',
        '<path class="fish-fin" d="M100 116C93 128 86 135 78 138C86 129 91 122 94 114Z"/>',
        '<path class="fish-fin" d="M83 85C99 88 113 97 116 108C102 103 89 99 77 99Z"/>',
        '<path class="fish-line" d="M83 30C75 51 75 105 85 121M38 80C46 86 55 86 62 83"/>',
        '<circle class="fish-spot" cx="105" cy="54" r="2"/><circle class="fish-spot" cx="132" cy="43" r="2"/><circle class="fish-spot" cx="158" cy="55" r="2"/><circle class="fish-spot" cx="186" cy="48" r="2"/><circle class="fish-spot" cx="211" cy="63" r="2"/><circle class="fish-spot" cx="120" cy="80" r="2"/><circle class="fish-spot" cx="150" cy="87" r="2"/><circle class="fish-spot" cx="181" cy="82" r="2"/><circle class="fish-spot" cx="207" cy="86" r="2"/>',
        '<circle class="fish-eye" cx="57" cy="67" r="4.8"/><circle class="fish-pupil" cx="56" cy="67" r="2.1"/>'
      ].join('');
    },
    ide: function () {
      return [
        '<path class="fish-fin" d="M254 77C267 55 284 39 302 31C294 54 294 98 302 122C284 114 267 97 254 77Z"/>',
        '<path class="fish-fin" d="M115 41C130 22 153 24 166 43C148 38 131 38 118 48Z"/>',
        '<path class="fish-fin" d="M163 107C176 121 194 120 205 110C192 108 179 102 171 97Z"/>',
        '<path class="fish-body" d="M25 77C31 58 57 43 95 39C145 33 200 46 238 67C244 71 250 74 257 77C250 79 244 82 238 86C200 105 145 119 95 114C57 110 31 96 25 77Z"/>',
        '<path class="fish-fin" d="M103 114C96 125 89 131 81 134C89 126 94 119 97 112Z"/>',
        '<path class="fish-fin" d="M79 84C95 86 108 94 112 105C98 100 86 98 75 98Z"/>',
        '<path class="fish-line" d="M76 43C68 59 68 94 77 110M25 78C34 82 43 82 49 79M86 76C128 69 186 70 244 77"/>',
        '<circle class="fish-eye" cx="52" cy="67" r="4.9"/><circle class="fish-pupil" cx="51" cy="67" r="2.2"/>'
      ].join('');
    },
    chub: function () {
      return [
        '<path class="fish-fin" d="M256 77C270 55 287 39 305 31C297 55 297 98 305 122C287 114 270 97 256 77Z"/>',
        '<path class="fish-fin" d="M127 41C138 23 158 23 167 42C151 38 138 38 129 48Z"/>',
        '<path class="fish-fin" d="M176 108C189 123 207 121 219 110C206 108 192 101 184 97Z"/>',
        '<path class="fish-body" d="M20 77C31 57 58 43 100 38C152 32 207 46 243 67C249 71 254 74 260 77C254 79 249 82 243 86C207 107 152 121 100 116C58 112 31 97 20 77Z"/>',
        '<path class="fish-fin" d="M104 114C97 125 90 131 82 134C90 126 95 119 98 112Z"/>',
        '<path class="fish-fin" d="M78 86C95 88 109 96 113 107C99 102 86 100 74 100Z"/>',
        '<path class="fish-line" d="M73 44C64 61 64 93 74 109M21 78C34 86 48 84 58 79M86 76C133 70 191 71 246 78"/>',
        '<circle class="fish-eye" cx="47" cy="67" r="5.2"/><circle class="fish-pupil" cx="46" cy="67" r="2.3"/>'
      ].join('');
    },
    tench: function () {
      return [
        '<path class="fish-fin" d="M252 76C264 51 284 34 301 31C294 55 294 98 301 121C284 118 264 102 252 76Z"/>',
        '<path class="fish-fin" d="M111 32C142 15 178 17 196 34C169 30 135 33 114 44Z"/>',
        '<path class="fish-fin" d="M153 113C179 126 207 118 224 97C202 105 174 106 153 102Z"/>',
        '<path class="fish-body" d="M32 78C37 52 68 31 112 29C162 26 209 43 241 67C247 71 253 74 260 77C253 79 247 82 241 86C209 106 162 124 112 121C68 119 37 103 32 78Z"/>',
        '<path class="fish-fin" d="M99 118C92 129 85 134 77 136C85 128 91 122 94 114Z"/>',
        '<path class="fish-fin" d="M78 84C96 85 109 91 114 100C100 99 87 97 74 97Z"/>',
        '<path class="fish-line" d="M82 33C73 52 73 103 83 117M33 80C43 85 52 85 59 82M90 77C132 71 188 73 246 80"/>',
        '<circle class="fish-spot" cx="107" cy="59" r="2"/><circle class="fish-spot" cx="134" cy="48" r="2"/><circle class="fish-spot" cx="163" cy="59" r="2"/><circle class="fish-spot" cx="192" cy="53" r="2"/><circle class="fish-spot" cx="216" cy="67" r="2"/><circle class="fish-spot" cx="140" cy="88" r="2"/><circle class="fish-spot" cx="173" cy="84" r="2"/><circle class="fish-spot" cx="200" cy="87" r="2"/>',
        '<circle class="fish-eye" cx="57" cy="68" r="4.7"/><circle class="fish-pupil" cx="56" cy="68" r="2.1"/>'
      ].join('');
    },
    burbot: function () {
      return [
        '<path class="fish-fin" d="M294 76C303 63 310 55 317 51C313 65 312 82 315 97C307 91 300 84 294 76Z"/>',
        '<path class="fish-fin" d="M146 54C180 43 225 54 255 71C219 64 180 61 151 68Z"/>',
        '<path class="fish-fin" d="M154 96C185 104 225 96 256 82C222 94 185 98 158 104Z"/>',
        '<path class="fish-body" d="M16 77C36 59 72 49 115 51C160 53 207 62 249 71C273 76 292 74 304 76C292 83 273 89 251 92C207 99 164 104 120 104C80 104 44 96 16 77Z"/>',
        '<path class="fish-fin" d="M83 88C102 89 116 97 121 108C107 102 94 100 79 100Z"/>',
        '<path class="fish-fin" d="M111 102C103 113 96 119 88 121C95 113 100 107 104 101Z"/>',
        '<path class="fish-detail" d="M83 58c8-5 16-2 17 5s-7 10-14 7-7-8-3-12ZM119 55c7-4 14 0 14 6s-6 8-12 5-6-7-2-11ZM153 60c8-4 15 0 15 6s-6 9-13 6-7-8-2-12ZM189 63c7-3 13 0 14 5s-5 8-11 6-7-7-3-11ZM221 68c6-3 12 0 12 5s-5 7-10 5-6-6-2-10ZM137 82c8-4 15 0 15 6s-6 9-13 6-7-8-2-12ZM172 82c8-3 15 0 15 6s-6 8-13 6-7-8-2-12ZM207 83c6-3 12 0 12 5s-5 7-10 5-6-6-2-10ZM101 89c4-2 8 0 8 4s-3 6-7 4-4-5-1-8Z"/>',
        '<circle class="fish-eye" cx="41" cy="66" r="4.2"/><circle class="fish-pupil" cx="40" cy="66" r="1.9"/>',
        '<path class="fish-line" d="M16 77C27 86 42 89 58 87M65 58C57 67 57 86 65 96M27 84C22 96 16 103 9 106M36 88C32 98 28 105 24 111"/>'
      ].join('');
    },
    ruffe: function () {
      return [
        '<path class="fish-fin" d="M243 77C251 56 267 43 282 39C276 57 276 94 284 113C267 108 252 95 243 77Z"/>',
        '<path class="fish-fin" d="M98 42 101 22 109 36 114 18 122 34 128 19 134 34 140 23 144 38Z"/>',
        '<path class="fish-fin" d="M151 38C164 24 182 28 190 45Z"/>',
        '<path class="fish-fin" d="M156 108C166 121 184 123 196 111C184 109 172 103 166 99Z"/>',
        '<path class="fish-body" d="M33 77C42 55 72 38 111 36C152 34 194 46 229 66C235 69 240 73 246 77C240 80 235 84 229 87C194 106 152 116 111 114C72 112 42 99 33 77Z"/>',
        '<path class="fish-fin" d="M101 112C94 123 87 128 80 131C87 123 93 116 96 109Z"/>',
        '<path class="fish-fin" d="M78 84C93 85 105 92 108 101C95 98 85 97 74 97Z"/>',
        '<path class="fish-stripe" d="M93 45C83 63 83 94 93 110"/>',
        '<path class="fish-stripe" d="M117 40C106 60 106 96 118 114"/>',
        '<path class="fish-stripe" d="M143 38C133 59 133 95 145 114"/>',
        '<path class="fish-stripe" d="M170 41C162 59 162 92 172 109"/>',
        '<circle class="fish-spot" cx="102" cy="62" r="2.3"/><circle class="fish-spot" cx="128" cy="52" r="2.3"/><circle class="fish-spot" cx="153" cy="65" r="2.3"/><circle class="fish-spot" cx="181" cy="59" r="2.3"/><circle class="fish-spot" cx="204" cy="76" r="2.3"/><circle class="fish-spot" cx="122" cy="88" r="2.3"/><circle class="fish-spot" cx="155" cy="87" r="2.3"/><circle class="fish-spot" cx="183" cy="88" r="2.3"/>',
        '<circle class="fish-eye" cx="57" cy="66" r="6.2"/><circle class="fish-pupil" cx="55.7" cy="66" r="2.7"/><circle cx="54.8" cy="64.6" r="1.1" fill="var(--fish-tint)"/>',
        '<path class="fish-line" d="M34 80C42 85 51 85 58 82M78 36C68 54 68 101 79 115"/>'
      ].join('');
    },
    catfish: function () {
      return [
        '<path class="fish-fin" d="M288 75C299 60 310 53 319 51C313 64 313 88 318 101C307 94 297 86 288 75Z"/>',
        '<path class="fish-fin" d="M104 49C114 34 132 34 140 48Z"/>',
        '<path class="fish-fin" d="M172 96C205 112 245 104 273 84C246 93 211 93 184 88Z"/>',
        '<path class="fish-body" d="M16 77C26 61 48 49 79 48C118 46 159 55 202 65C238 72 268 74 293 75C277 82 254 87 221 93C174 103 128 108 90 102C58 97 33 90 16 77Z"/>',
        '<path class="fish-fin" d="M71 88C90 87 108 95 116 108C100 102 84 100 66 101Z"/>',
        '<circle class="fish-eye" cx="43" cy="66" r="4.2"/><circle class="fish-pupil" cx="42" cy="66" r="1.9"/>',
        '<path class="fish-line" d="M17 78C34 88 56 90 76 84M68 54C58 65 57 86 66 96"/>',
        '<path d="M21 81C13 92 8 102 4 113M29 85C22 100 22 112 20 123M37 87C39 100 45 109 52 115M46 89C55 101 65 107 74 108" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/>'
      ].join('');
    },
    grayling: function () {
      return [
        '<path class="fish-fin" d="M266 77C279 55 295 40 313 31C305 55 305 97 313 122C295 113 279 97 266 77Z"/>',
        '<path class="fish-fin" d="M128 47C139 21 162 9 184 12C174 25 174 39 186 52C168 48 148 48 132 53Z"/>',
        '<path class="fish-fin" d="M217 54C224 45 234 45 239 52C231 54 224 56 219 60Z"/>',
        '<path class="fish-fin" d="M181 98C195 112 214 113 226 102C212 101 198 95 190 89Z"/>',
        '<path class="fish-body" d="M22 77C33 60 63 49 104 45C151 41 204 52 244 67C250 71 255 74 263 77C255 79 250 82 244 86C204 102 151 112 104 107C63 102 33 91 22 77Z"/>',
        '<path class="fish-fin" d="M109 103C101 114 94 121 86 124C94 115 99 109 102 101Z"/>',
        '<path class="fish-fin" d="M76 83C93 84 108 91 114 102C98 98 86 96 74 97Z"/>',
        '<path class="fish-line" d="M74 50C66 64 66 92 75 104M23 78C33 82 42 81 48 78"/>',
        '<g class="fish-spot"><circle cx="97" cy="62" r="2"/><circle cx="118" cy="55" r="1.8"/><circle cx="142" cy="59" r="2"/><circle cx="164" cy="52" r="1.8"/><circle cx="186" cy="61" r="2"/><circle cx="207" cy="68" r="1.8"/><circle cx="111" cy="82" r="2"/><circle cx="134" cy="89" r="1.8"/><circle cx="158" cy="85" r="2"/><circle cx="179" cy="92" r="1.7"/><circle cx="200" cy="82" r="1.8"/><circle cx="222" cy="77" r="1.7"/><circle cx="148" cy="72" r="1.7"/><circle cx="175" cy="71" r="1.7"/></g>',
        '<circle class="fish-eye" cx="48" cy="67" r="4.3"/><circle class="fish-pupil" cx="47" cy="67" r="1.9"/>'
      ].join('');
    },
    taimen: function () {
      return [
        '<path class="fish-fin fish-fin--accent" d="M276 77C289 54 303 38 318 29C312 54 312 99 319 124C303 114 289 98 276 77Z"/>',
        '<path class="fish-fin" d="M129 47C140 27 158 26 168 44C154 42 142 42 132 50Z"/>',
        '<path class="fish-fin" d="M222 53C229 44 240 44 246 51C238 54 231 56 225 60Z"/>',
        '<path class="fish-fin" d="M179 99C192 113 210 113 223 102C210 101 196 95 187 89Z"/>',
        '<path class="fish-body" d="M19 78C33 59 65 45 107 41C161 35 218 47 254 67C260 71 265 74 273 77C265 79 260 82 254 87C218 104 161 116 107 110C65 104 33 93 19 78Z"/>',
        '<path class="fish-fin" d="M107 105C99 116 92 122 84 126C92 117 97 111 100 103Z"/>',
        '<path class="fish-fin" d="M78 85C95 86 109 94 113 104C99 100 87 98 75 99Z"/>',
        '<path class="fish-stripe" d="M85 93C128 85 186 84 243 88" opacity=".28"/>',
        '<g class="fish-spot"><circle cx="96" cy="58" r="2"/><circle cx="116" cy="51" r="1.8"/><circle cx="138" cy="57" r="2"/><circle cx="162" cy="49" r="1.8"/><circle cx="184" cy="59" r="2"/><circle cx="207" cy="64" r="1.8"/><circle cx="228" cy="70" r="1.7"/><circle cx="110" cy="79" r="2"/><circle cx="132" cy="84" r="1.8"/><circle cx="154" cy="76" r="2"/><circle cx="178" cy="87" r="1.7"/><circle cx="201" cy="79" r="1.8"/><circle cx="221" cy="81" r="1.7"/><circle cx="146" cy="68" r="1.7"/></g>',
        '<circle class="fish-eye" cx="47" cy="66" r="4.4"/><circle class="fish-pupil" cx="46" cy="66" r="1.9"/>',
        '<path class="fish-line" d="M20 79C34 85 49 83 60 76M73 46C64 62 64 92 73 107"/>'
      ].join('');
    },
    whitefish: function () {
      return [
        '<path class="fish-fin" d="M270 77C283 55 298 40 315 31C307 55 307 98 315 122C298 113 283 97 270 77Z"/>',
        '<path class="fish-fin" d="M128 43C140 25 157 24 169 40C154 39 141 42 131 49Z"/>',
        '<path class="fish-fin" d="M225 53C232 44 243 44 249 51C241 54 234 56 228 60Z"/>',
        '<path class="fish-fin" d="M181 99C195 113 213 114 227 102C212 101 198 95 189 89Z"/>',
        '<path class="fish-body" d="M25 78C35 61 64 46 104 41C153 36 207 48 247 67C253 71 258 74 265 77C258 79 253 82 247 86C207 104 153 114 104 108C64 103 35 93 25 78Z"/>',
        '<path class="fish-fin" d="M108 103C100 115 93 121 85 124C93 115 98 109 101 101Z"/>',
        '<path class="fish-fin" d="M77 84C94 85 109 92 114 103C99 99 86 97 74 98Z"/>',
        '<path class="fish-line" d="M73 48C65 63 65 93 74 104M26 79C36 83 45 82 52 78M85 78C131 72 186 72 251 78"/>',
        '<circle class="fish-spot" cx="110" cy="59" r="1.7"/><circle class="fish-spot" cx="134" cy="53" r="1.7"/><circle class="fish-spot" cx="158" cy="58" r="1.7"/><circle class="fish-spot" cx="182" cy="54" r="1.7"/><circle class="fish-spot" cx="206" cy="64" r="1.7"/><circle class="fish-spot" cx="124" cy="86" r="1.7"/><circle class="fish-spot" cx="150" cy="88" r="1.7"/><circle class="fish-spot" cx="176" cy="85" r="1.7"/><circle class="fish-spot" cx="202" cy="86" r="1.7"/>',
        '<circle class="fish-eye" cx="50" cy="66" r="4.6"/><circle class="fish-pupil" cx="49" cy="66" r="2"/>'
      ].join('');
    },
    peled: function () {
      return [
        '<path class="fish-fin" d="M268 77C281 54 296 38 313 30C305 54 305 100 313 124C296 115 281 98 268 77Z"/>',
        '<path class="fish-fin" d="M116 40C132 18 157 17 174 36C153 32 134 35 121 46Z"/>',
        '<path class="fish-fin" d="M222 48C230 39 241 40 248 47C240 50 232 53 226 57Z"/>',
        '<path class="fish-fin" d="M159 109C181 128 213 127 239 107C215 113 183 113 166 104Z"/>',
        '<path class="fish-body" d="M30 78C37 53 68 27 113 24C165 20 216 41 247 65C253 69 258 73 266 77C258 80 253 83 247 87C216 108 165 128 113 124C68 120 37 102 30 78Z"/>',
        '<path class="fish-fin" d="M93 115C87 127 80 134 70 138C79 129 84 122 87 112Z"/>',
        '<path class="fish-fin" d="M74 83C92 83 108 91 114 101C98 97 85 96 72 97Z"/>',
        '<path class="fish-line" d="M81 30C71 51 71 105 82 121M31 80C41 86 51 85 59 81M88 77C135 70 191 71 252 78"/>',
        '<circle class="fish-spot" cx="112" cy="52" r="1.8"/><circle class="fish-spot" cx="136" cy="42" r="1.8"/><circle class="fish-spot" cx="160" cy="50" r="1.8"/><circle class="fish-spot" cx="184" cy="43" r="1.8"/><circle class="fish-spot" cx="208" cy="56" r="1.8"/><circle class="fish-spot" cx="126" cy="78" r="1.8"/><circle class="fish-spot" cx="153" cy="86" r="1.8"/><circle class="fish-spot" cx="180" cy="82" r="1.8"/><circle class="fish-spot" cx="206" cy="84" r="1.8"/>',
        '<circle class="fish-eye" cx="57" cy="67" r="5"/><circle class="fish-pupil" cx="56" cy="67" r="2.2"/>'
      ].join('');
    },
    vendace: function () {
      return [
        '<path class="fish-fin" d="M253 77C266 55 282 39 300 31C292 55 292 98 300 122C282 114 266 97 253 77Z"/>',
        '<path class="fish-fin" d="M127 43C139 26 155 25 166 42C151 39 139 41 130 49Z"/>',
        '<path class="fish-fin" d="M217 52C224 44 235 44 241 51C233 54 225 56 220 60Z"/>',
        '<path class="fish-fin" d="M178 98C191 112 208 113 221 102C207 101 193 95 185 88Z"/>',
        '<path class="fish-body" d="M26 78C35 63 62 50 100 47C145 44 197 54 235 68C242 71 247 74 254 77C247 79 242 82 235 86C197 99 145 109 100 105C62 102 35 93 26 78Z"/>',
        '<path class="fish-fin" d="M104 102C96 114 89 120 81 123C89 114 94 108 97 100Z"/>',
        '<path class="fish-fin" d="M74 84C90 85 104 92 108 101C94 98 82 96 71 97Z"/>',
        '<path class="fish-line" d="M70 52C62 65 62 92 71 102M27 79C35 82 43 81 48 77M82 77C126 71 181 72 241 78"/>',
        '<circle class="fish-eye" cx="52" cy="67" r="5"/><circle class="fish-pupil" cx="51" cy="67" r="2.2"/>'
      ].join('');
    },
    trout: function () {
      return [
        '<path class="fish-fin fish-fin--accent" d="M262 77C274 59 291 50 310 47C301 64 301 91 310 108C291 105 274 96 262 77Z"/>',
        '<path class="fish-fin" d="M124 43C137 25 154 24 166 41C151 39 138 42 128 49Z"/>',
        '<path class="fish-fin" d="M219 54C226 45 238 44 245 52C236 55 228 57 222 61Z"/>',
        '<path class="fish-fin" d="M174 103C188 117 207 117 221 106C206 105 191 99 182 93Z"/>',
        '<path class="fish-body" d="M25 78C35 59 66 40 108 38C159 35 212 49 247 67C253 71 258 74 266 77C258 79 253 82 247 86C212 104 159 117 108 112C66 108 35 94 25 78Z"/>',
        '<path class="fish-fin" d="M103 108C95 120 87 126 79 129C88 120 93 113 96 106Z"/>',
        '<path class="fish-fin" d="M74 85C91 86 106 94 110 104C96 100 83 98 72 99Z"/>',
        '<path class="fish-stripe" d="M82 91C128 79 187 81 246 86" opacity=".35"/>',
        '<g class="fish-spot"><circle cx="94" cy="56" r="2.1"/><circle cx="112" cy="49" r="1.8"/><circle cx="132" cy="58" r="2.1"/><circle cx="154" cy="47" r="1.9"/><circle cx="176" cy="59" r="2.2"/><circle cx="199" cy="57" r="1.8"/><circle cx="221" cy="68" r="2.1"/><circle cx="104" cy="78" r="2.1"/><circle cx="125" cy="84" r="1.9"/><circle cx="147" cy="72" r="2.1"/><circle cx="169" cy="86" r="1.9"/><circle cx="191" cy="77" r="2.1"/><circle cx="213" cy="84" r="1.8"/><circle cx="233" cy="81" r="1.8"/><circle cx="160" cy="64" r="1.9"/><circle cx="192" cy="66" r="1.9"/></g>',
        '<circle class="fish-eye" cx="48" cy="67" r="4.8"/><circle class="fish-pupil" cx="47" cy="67" r="2.1"/>',
        '<path class="fish-line" d="M26 79C36 85 46 83 54 78M74 44C65 60 65 95 75 109"/>'
      ].join('');
    },
    sterlet: function () {
      return [
        '<path class="fish-fin" d="M286 72C298 55 309 38 319 22C314 47 313 83 319 106C307 94 297 86 286 82Z"/>',
        '<path class="fish-fin" d="M161 63C173 48 190 47 201 61Z"/>',
        '<path class="fish-fin" d="M186 91C198 103 214 103 224 93C212 93 200 90 192 86Z"/>',
        '<path class="fish-body" d="M14 77C33 66 62 60 97 59C146 58 198 66 241 71C258 73 275 75 291 72C286 80 286 85 292 92C272 90 252 92 230 95C185 101 142 102 98 96C64 91 35 89 14 77Z"/>',
        '<path class="fish-fin" d="M79 86C96 87 109 94 113 104C100 99 87 96 74 97Z"/>',
        '<g class="fish-detail"><path d="M73 62l6-5 6 5-6 4Z"/><path d="M101 59l6-5 6 5-6 4Z"/><path d="M130 61l6-5 6 5-6 4Z"/><path d="M160 64l6-5 6 5-6 4Z"/><path d="M190 67l6-5 6 5-6 4Z"/><path d="M220 70l6-5 6 5-6 4Z"/><path d="M250 73l6-5 6 5-6 4Z"/><path d="M88 75l5-4 5 4-5 4Z"/><path d="M116 74l5-4 5 4-5 4Z"/><path d="M146 76l5-4 5 4-5 4Z"/><path d="M176 78l5-4 5 4-5 4Z"/><path d="M206 80l5-4 5 4-5 4Z"/><path d="M236 82l5-4 5 4-5 4Z"/></g>',
        '<circle class="fish-eye" cx="44" cy="72" r="3.8"/><circle class="fish-pupil" cx="43" cy="72" r="1.7"/>',
        '<path class="fish-line" d="M15 78C26 83 36 85 47 86M66 64C59 71 58 83 64 90M45 86C41 93 38 99 36 106M52 87C49 95 48 103 48 109M59 87C58 95 60 101 63 106"/>'
      ].join('');
    },
    dace: function () {
      return [
        '<path class="fish-fin" d="M249 77C262 55 278 40 296 32C288 56 288 98 296 122C278 114 262 97 249 77Z"/>',
        '<path class="fish-fin" d="M128 44C140 27 156 28 166 44C151 41 139 43 131 50Z"/>',
        '<path class="fish-fin" d="M172 101C185 114 202 113 213 103C200 102 187 96 180 91Z"/>',
        '<path class="fish-body" d="M29 77C39 64 69 52 106 50C148 48 194 57 231 68C237 70 242 73 248 77C242 79 237 82 231 85C194 97 148 105 106 102C69 100 39 90 29 77Z"/>',
        '<path class="fish-fin" d="M105 101C97 113 90 119 82 122C90 113 95 107 98 99Z"/>',
        '<path class="fish-fin" d="M77 84C92 85 105 92 109 102C96 98 85 96 74 97Z"/>',
        '<path class="fish-line" d="M77 54C69 64 69 89 78 99M30 78C37 81 45 80 50 77M86 77C124 71 178 72 235 78"/>',
        '<circle class="fish-eye" cx="53" cy="67" r="4.5"/><circle class="fish-pupil" cx="52" cy="67" r="2"/>'
      ].join('');
    },
    gudgeon: function () {
      return [
        '<path class="fish-fin" d="M225 77C235 59 251 47 267 43C260 59 260 94 267 111C251 107 235 94 225 77Z"/>',
        '<path class="fish-fin" d="M124 52C135 37 149 35 158 48Z"/>',
        '<path class="fish-fin" d="M165 92C176 105 191 104 200 95Z"/>',
        '<path class="fish-body" d="M34 78C45 65 73 55 108 53C146 51 187 59 219 70C225 72 230 75 236 77C230 80 225 82 219 85C187 95 146 102 108 97C73 94 45 89 34 78Z"/>',
        '<path class="fish-fin" d="M78 83C92 84 103 91 107 99C96 96 85 95 74 96Z"/>',
        '<path class="fish-spot" d="M92 62c4-2 8 0 8 4s-4 6-8 4-3-6 0-8ZM118 56c4-2 8 0 8 4s-4 6-8 4-3-6 0-8ZM146 60c4-2 8 0 8 4s-4 6-8 4-3-6 0-8ZM172 64c4-2 8 0 8 4s-4 6-8 4-3-6 0-8ZM112 82c5-2 9 0 9 4s-4 6-9 4-3-6 0-8ZM140 88c5-2 9 0 9 4s-4 6-9 4-3-6 0-8ZM168 86c4-2 8 0 8 4s-4 6-8 4-3-6 0-8ZM196 83c4-2 8 0 8 4s-4 6-8 4-3-6 0-8Z"/>',
        '<circle class="fish-eye" cx="56" cy="68" r="4.4"/><circle class="fish-pupil" cx="55" cy="68" r="2"/>',
        '<path class="fish-line" d="M35 80C41 84 48 84 53 82M75 58C69 67 69 87 76 96M38 82C36 90 34 94 31 97"/>'
      ].join('');
    },
    rotan: function () {
      return [
        '<path class="fish-fin" d="M254 77C266 54 283 39 300 35C293 55 293 97 300 116C282 111 266 98 254 77Z"/>',
        '<path class="fish-fin" d="M104 38 108 20 115 34 120 17 128 33 134 19 140 34 147 24 151 41Z"/>',
        '<path class="fish-fin" d="M154 37C168 24 185 28 193 45Z"/>',
        '<path class="fish-fin" d="M164 104C175 119 194 122 208 110C194 108 181 101 174 96Z"/>',
        '<path class="fish-body" d="M27 77C37 52 68 30 111 27C158 24 204 43 236 67C242 71 248 74 255 77C248 80 242 83 236 87C204 108 158 124 111 121C68 118 37 101 27 77Z"/>',
        '<path class="fish-fin" d="M107 108C100 119 93 124 86 127C93 119 98 113 101 105Z"/>',
        '<path class="fish-fin" d="M82 82C98 83 112 91 116 101C102 97 90 96 78 97Z"/>',
        '<path class="fish-detail" d="M92 46c10-5 20-2 21 6s-8 12-17 9-9-10-4-15ZM131 39c9-4 18 0 18 7s-8 10-15 7-7-9-3-14ZM169 49c9-4 18 0 18 7s-8 11-16 8-7-10-2-15ZM114 82c10-4 20 0 20 8s-9 12-18 8-8-11-2-16ZM158 88c10-4 20 0 20 8s-9 12-18 8-8-11-2-16ZM199 83c8-3 16 0 16 6s-7 9-14 6-6-8-2-12Z"/>',
        '<circle class="fish-eye" cx="51" cy="64" r="4.9"/><circle class="fish-pupil" cx="50" cy="64" r="2.2"/>',
        '<path class="fish-line" d="M28 81C39 89 53 89 64 82M81 34C72 52 72 101 82 115"/>'
      ].join('');
    },
    bleak: function () {
      return [
        '<path class="fish-fin" d="M255 77C268 58 282 45 298 39C290 56 290 96 298 113C282 107 268 96 255 77Z"/>',
        '<path class="fish-fin" d="M132 58C142 46 155 46 162 57Z"/>',
        '<path class="fish-fin" d="M174 88C186 98 201 96 209 88C199 88 188 84 181 82Z"/>',
        '<path class="fish-body" d="M27 74C44 64 80 58 118 56C160 54 203 62 236 70C242 72 247 75 252 77C247 79 242 81 236 84C203 91 160 99 118 96C80 94 44 88 27 74Z"/>',
        '<path class="fish-fin" d="M108 88C100 98 93 103 85 105C93 98 98 93 101 86Z"/>',
        '<path class="fish-fin" d="M74 79C88 80 100 86 104 93C91 90 81 89 71 90Z"/>',
        '<path class="fish-line" d="M68 61C61 71 61 84 68 91M27 73C34 74 40 75 44 78M80 78C120 73 170 74 224 78"/>',
        '<circle class="fish-eye" cx="49" cy="68" r="4.1"/><circle class="fish-pupil" cx="48" cy="68" r="1.8"/>'
      ].join('');
    },
    carp: function () {
      return [
        '<path class="fish-fin fish-fin--accent" d="M256 77C268 53 285 35 303 29C295 53 296 101 304 123C285 116 268 100 256 77Z"/>',
        '<path class="fish-fin" d="M104 28C132 12 174 14 201 32C172 30 135 32 109 42Z"/>',
        '<path class="fish-fin" d="M148 118C171 132 203 130 226 110C205 114 177 114 156 110Z"/>',
        '<path class="fish-body" d="M31 78C35 51 67 27 113 23C164 19 214 39 243 65C249 70 254 73 262 77C254 80 249 83 243 87C214 110 164 130 113 128C67 126 35 107 31 78Z"/>',
        '<path class="fish-fin" d="M98 117C91 129 84 135 75 138C84 129 89 122 92 113Z"/>',
        '<path class="fish-fin" d="M79 85C96 88 110 96 114 107C100 102 87 99 74 99Z"/>',
        '<path class="fish-line" d="M81 30C72 51 72 105 83 122M32 80C42 86 52 86 59 83"/>',
        '<g class="fish-detail"><path d="M99 50c5-3 10 0 10 5s-5 7-10 5-4-7 0-10ZM126 40c5-3 10 0 10 5s-5 7-10 5-4-7 0-10ZM154 47c5-3 10 0 10 5s-5 7-10 5-4-7 0-10ZM182 43c5-3 10 0 10 5s-5 7-10 5-4-7 0-10ZM208 58c5-3 10 0 10 5s-5 7-10 5-4-7 0-10ZM116 72c5-3 10 0 10 5s-5 7-10 5-4-7 0-10ZM146 82c5-3 10 0 10 5s-5 7-10 5-4-7 0-10ZM177 78c5-3 10 0 10 5s-5 7-10 5-4-7 0-10ZM205 82c5-3 10 0 10 5s-5 7-10 5-4-7 0-10Z"/></g>',
        '<circle class="fish-eye" cx="57" cy="67" r="4.7"/><circle class="fish-pupil" cx="56" cy="67" r="2.1"/>',
        '<path class="fish-line" d="M38 83C46 88 54 89 61 86M44 86C40 94 38 99 37 104M51 88C50 95 52 100 55 103"/>'
      ].join('');
    }
  };

  function fish(kind, cls) {
    const fn = FISH[kind] || FISH.roach;
    return '<svg class="fish-svg' + (cls ? ' ' + cls : '') + '" viewBox="0 0 320 150" aria-hidden="true" focusable="false">' + fn() + '</svg>';
  }

  /* ============ Глифы наживок и приманок ============ */
  const BAIT = {
    worm: '<path d="M14 46c8-18 15-26 25-22 9 4 5 15 0 22-5 8-1 15 9 8 10-7 16-25 25-29 9-4 12 5 7 14" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/><path d="M18 45c7-13 12-18 19-16M48 27c6 0 9 5 7 12" fill="none" stroke="var(--glyph-accent, #c96b32)" stroke-width="2" stroke-linecap="round" opacity=".75"/>',
    maggot: '<g fill="currentColor"><ellipse cx="22" cy="40" rx="9" ry="15" transform="rotate(-24 22 40)"/><ellipse cx="39" cy="30" rx="8" ry="14" transform="rotate(12 39 30)" opacity=".8"/><ellipse cx="43" cy="46" rx="7" ry="12" transform="rotate(32 43 46)" opacity=".62"/></g><path d="M17 32c3-4 7-6 11-6M35 20c3-2 6-2 9-1" fill="none" stroke="var(--glyph-accent, #c96b32)" stroke-width="2" stroke-linecap="round" opacity=".7"/>',
    bloodworm: '<g fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"><path d="M13 46c6-12 12-21 19-22 7-1 8 7 2 13-6 6-1 13 7 10 8-3 12-13 16-19"/><path d="M22 51c8-9 12-18 20-21 7-3 11 3 8 10-3 7 1 12 8 10" opacity=".72"/><path d="M37 15c2-5 5-8 9-9" opacity=".8"/></g><path d="M18 38c5-7 9-12 14-15" fill="none" stroke="var(--glyph-accent, #c96b32)" stroke-width="1.5" opacity=".8"/>',
    mormysh: '<path d="M22 35c8-13 23-17 31-9 6 6 3 15-5 19-7 3-12 7-13 13" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="M30 27c5-5 11-7 17-6M37 41c4-2 7-5 9-9M47 46l4 4M20 47l-4 5M30 50l-3 5M40 55l-2 5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M50 37c3 2 4 6 2 9" fill="none" stroke="var(--glyph-accent, #c96b32)" stroke-width="2" stroke-linecap="round"/>',
    livebait: '<path d="M8 33c8-11 21-13 31-6 4-4 8-8 13-10-1 7-1 15 0 22-5-3-9-6-13-10-10 7-23 5-31-6Z" fill="currentColor"/><circle cx="18" cy="30" r="2" fill="var(--glyph-accent, #f4eddf)"/><path d="M22 39c7 6 17 7 25 3" fill="none" stroke="currentColor" stroke-width="2" opacity=".45"/>',
    liver: '<path d="M12 28c3-11 14-16 26-14 12 1 17 10 12 20-4 9-12 13-20 15-8 2-16-1-18-8-1-4 0-9 0-13Z" fill="currentColor"/><path d="M19 25c6-4 15-5 22-2M26 35c5 1 10-1 13-4" fill="none" stroke="var(--glyph-accent, #f4eddf)" stroke-width="2" stroke-linecap="round" opacity=".65"/><circle cx="45" cy="36" r="3" fill="currentColor" opacity=".55"/>',
    dough: '<circle cx="32" cy="33" r="18" fill="currentColor"/><path d="M20 27c5-7 14-11 22-9M18 36c6 8 18 12 28 7M28 19c3 12 13 20 24 21" fill="none" stroke="var(--glyph-accent, #f4eddf)" stroke-width="2.2" stroke-linecap="round" opacity=".6"/>',
    grain: '<g fill="currentColor"><ellipse cx="24" cy="25" rx="7" ry="12" transform="rotate(-30 24 25)"/><ellipse cx="42" cy="27" rx="7" ry="12" transform="rotate(22 42 27)"/><ellipse cx="32" cy="42" rx="7" ry="12" transform="rotate(4 32 42)"/></g><path d="M24 17c0-5 2-8 5-10M42 17c2-4 4-6 7-7" fill="none" stroke="var(--glyph-accent, #c96b32)" stroke-width="2" stroke-linecap="round"/>',
    corn: '<g fill="currentColor"><ellipse cx="23" cy="33" rx="9" ry="12" transform="rotate(-18 23 33)"/><ellipse cx="40" cy="29" rx="9" ry="12" transform="rotate(18 40 29)"/><ellipse cx="33" cy="43" rx="9" ry="11" transform="rotate(-3 33 43)"/></g><g fill="var(--glyph-accent, #f4eddf)" opacity=".55"><ellipse cx="21" cy="30" rx="2" ry="4"/><ellipse cx="39" cy="26" rx="2" ry="4"/><ellipse cx="32" cy="41" rx="2" ry="4"/></g>',
    pea: '<g fill="currentColor"><circle cx="23" cy="29" r="11"/><circle cx="41" cy="33" r="12"/><circle cx="29" cy="46" r="10"/></g><circle cx="20" cy="25" r="2.5" fill="var(--glyph-accent, #f4eddf)" opacity=".55"/><circle cx="38" cy="29" r="2.5" fill="var(--glyph-accent, #f4eddf)" opacity=".55"/>',
    bread: '<path d="M12 44V25c0-8 8-13 20-13s20 5 20 13v19c0 5-9 7-20 7s-20-2-20-7Z" fill="currentColor"/><path d="M12 25c0-8 8-13 20-13s20 5 20 13c0 7-10 10-20 10S12 32 12 25Z" fill="var(--glyph-accent, #f4eddf)" opacity=".55"/><path d="M22 33v10M33 32v11M43 31v8" fill="none" stroke="var(--glyph-accent, #f4eddf)" stroke-width="2" stroke-linecap="round" opacity=".6"/>',
    cheese: '<path d="M10 44 36 18l18 8v18H10Z" fill="currentColor"/><path d="m36 18 18 8H26L10 44V30L36 18Z" fill="var(--glyph-accent, #f4eddf)" opacity=".45"/><circle cx="36" cy="38" r="3.2" fill="var(--glyph-accent, #f4eddf)" opacity=".75"/><circle cx="48" cy="42" r="2.2" fill="var(--glyph-accent, #f4eddf)" opacity=".75"/><circle cx="29" cy="46" r="1.8" fill="var(--glyph-accent, #f4eddf)" opacity=".7"/>',
    spinner: '<ellipse cx="36" cy="23" rx="15" ry="9" transform="rotate(-35 36 23)" fill="currentColor"/><path d="M28 27c8-9 19-12 28-8" fill="none" stroke="var(--glyph-accent, #f4eddf)" stroke-width="2" stroke-linecap="round" opacity=".7"/><path d="M23 33c-8 6-9 15-3 21M27 40c-5 4-5 10-2 14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="21" cy="56" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M34 29c8 3 13 10 12 18" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="2 4" stroke-linecap="round"/>',
    spoon: '<path d="M44 8c14 6 14 28 2 41-9 10-22 10-26 2-4-9 5-21 12-30 4-6 7-12 12-13Z" fill="currentColor"/><path d="M39 17c4-2 8 0 9 5 1 6-3 14-9 22-7 9-15 13-19 9" fill="none" stroke="var(--glyph-accent, #f4eddf)" stroke-width="2.3" stroke-linecap="round" opacity=".6"/><path d="M22 45c-5 3-9 7-9 12M20 50l-5 2M17 54l5 2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    wobbler: '<path d="M8 35c8-11 21-14 31-8 5-3 10-7 15-8-2 7-2 15 0 22-5-2-10-5-15-8-10 6-23 4-31-8Z" fill="currentColor"/><path d="M10 38 3 50" stroke="var(--glyph-accent, #f4eddf)" stroke-width="3" stroke-linecap="round"/><circle cx="18" cy="32" r="2.6" fill="var(--glyph-accent, #f4eddf)"/><path d="M36 18c5-6 11-8 17-7M22 47l1 9M46 40l7 5M48 48l6-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".8"/><path d="M30 48c7 2 12 7 14 12M27 56h12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    jig: '<circle cx="30" cy="18" r="9" fill="currentColor"/><path d="M30 27v13c0 9 8 12 14 8 4-3 4-8 2-11" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M44 42c8-4 14-12 13-21-8 5-13 11-16 17" fill="currentColor"/><path d="M28 42c-8 4-12 11-10 19 7-3 12-9 13-15" fill="currentColor" opacity=".5"/>',
    balance: '<path d="M32 8c8 6 13 18 12 30-1 8-5 12-12 12s-11-4-12-12c-1-12 4-24 12-30Z" fill="currentColor"/><circle cx="32" cy="19" r="2.6" fill="var(--glyph-accent, #f4eddf)"/><path d="M27 33c4 4 8 4 12 0" fill="none" stroke="var(--glyph-accent, #f4eddf)" stroke-width="2" stroke-linecap="round" opacity=".7"/><path d="M20 44 32 58l12-14M32 58v-5" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>',
    mormyshka: '<circle cx="32" cy="19" r="8" fill="currentColor"/><path d="M24 19h16M32 11v16" stroke="var(--glyph-accent, #f4eddf)" stroke-width="1.6" opacity=".6"/><path d="M32 27v10c0 8 7 12 13 9 5-3 5-9 2-12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M44 43l5 7M45 48l5-1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M16 38c1 8 4 13 9 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".35"/>',
    fly: '<path d="M35 27c8-12 18-18 24-17-1 7-6 13-12 18 8 3 13 9 12 17-9 0-17-6-22-14" fill="currentColor" opacity=".85"/><path d="M32 22c-7-8-14-9-20-6 3 8 8 12 15 14-7 2-11 8-11 14 8-1 14-5 18-11" fill="currentColor" opacity=".55"/><path d="M33 27c-2 12 0 22 8 27 2-8 2-19-3-27" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M39 54c-1 6 3 9 8 8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    streamer: '<path d="M10 31c10-10 25-11 37-3 6-6 11-9 17-8-3 7-4 13-3 21-6-1-11-4-15-8-12 8-26 7-36-2Z" fill="currentColor"/><path d="M44 33c9 4 14 12 13 22-10-2-17-8-22-16M34 39c4 6 10 9 17 8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" opacity=".75"/><circle cx="21" cy="28" r="2.4" fill="var(--glyph-accent, #f4eddf)"/><path d="M32 23c6 0 10 3 13 8M28 42c8 0 14 4 18 10" fill="none" stroke="var(--glyph-accent, #f4eddf)" stroke-width="1.6" stroke-linecap="round" opacity=".6"/>',
    groundbait: '<path d="M10 30h44c0 14-7 23-22 23S10 44 10 30Z" fill="currentColor"/><path d="M10 30c0-8 10-13 22-13s22 5 22 13" fill="var(--glyph-accent, #f4eddf)" opacity=".5"/><circle cx="23" cy="25" r="2.2" fill="currentColor"/><circle cx="33" cy="21" r="2.5" fill="currentColor"/><circle cx="42" cy="26" r="2" fill="currentColor"/><path d="M18 38h28" stroke="var(--glyph-accent, #f4eddf)" stroke-width="2" stroke-linecap="round" opacity=".65"/>',
    pellet: '<g fill="currentColor"><ellipse cx="22" cy="28" rx="9" ry="7" transform="rotate(-20 22 28)"/><ellipse cx="42" cy="26" rx="9" ry="7" transform="rotate(20 42 26)"/><ellipse cx="32" cy="42" rx="9" ry="7"/></g><g fill="var(--glyph-accent, #f4eddf)" opacity=".5"><circle cx="21" cy="27" r="2"/><circle cx="41" cy="25" r="2"/><circle cx="31" cy="41" r="2"/></g>',
    cicada: '<path d="M32 9c7 0 11 6 10 13l-2 18c-1 7-4 11-8 11s-7-4-8-11l-2-18C21 15 25 9 32 9Z" fill="currentColor"/><path d="M24 24c-8 3-13 10-12 19 8-2 13-7 16-13M40 24c8 3 13 10 12 19-8-2-13-7-16-13" fill="currentColor" opacity=".55"/><circle cx="32" cy="17" r="3" fill="var(--glyph-accent, #f4eddf)"/><path d="M32 41c-4 6-4 12 0 17 4-5 4-11 0-17Z" fill="currentColor" opacity=".7"/>'
  };
  function baitGlyph(kind) {
    const body = BAIT[kind] || BAIT.worm;
    return '<svg class="glyph-svg" viewBox="0 0 64 64" aria-hidden="true" focusable="false">' + body + '</svg>';
  }

  /* ============ Иллюстрации к рецептам ============ */
  const DISH = {
    pot: '<ellipse cx="80" cy="101" rx="55" ry="9" fill="currentColor" opacity=".12"/><path d="M25 58h110v18c0 18-15 26-32 26H57c-17 0-32-8-32-26V58Z" fill="currentColor" opacity=".9"/><path d="M19 58h122" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="M31 58c0-10 10-15 20-15M129 58c0-9-8-14-17-14" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="M58 32c-6-8 6-11 0-19M80 29c-7-9 7-13 0-22M102 32c-6-8 6-11 0-19" fill="none" stroke="var(--dish-accent, #c96b32)" stroke-width="3.4" stroke-linecap="round"/><path d="M43 84c11 5 26 5 37 0" fill="none" stroke="var(--dish-accent, #f4eddf)" stroke-width="3" stroke-linecap="round" opacity=".7"/><path d="M58 92c1 5 4 8 8 8M102 92c-1 5-4 8-8 8" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" opacity=".5"/>',
    pan: '<ellipse cx="86" cy="88" rx="62" ry="21" fill="currentColor" opacity=".16"/><path d="M22 63c8-17 34-25 62-24 28 1 46 9 53 22 6 11-5 23-31 29-33 8-70 2-82-8-6-5-6-12-2-19Z" fill="currentColor" opacity=".9"/><path d="M20 62c14-19 52-27 86-21 18 3 29 10 32 18" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M132 61 157 42c4-3 8 1 5 5l-21 27" fill="currentColor" opacity=".75"/><path d="M44 56c12-10 35-14 57-9 11 2 20 7 25 13" fill="none" stroke="var(--dish-accent, #f4eddf)" stroke-width="4" stroke-linecap="round" opacity=".75"/><path d="M58 39c-5-8 6-10 1-18M83 35c-6-8 6-12 0-20M105 42c-4-6 5-9 1-15" fill="none" stroke="var(--dish-accent, #c96b32)" stroke-width="3" stroke-linecap="round"/>',
    foil: '<ellipse cx="80" cy="101" rx="54" ry="9" fill="currentColor" opacity=".13"/><path d="M23 85c7-24 14-40 26-44 8-3 14 1 20 2 14 2 31 2 47-3-3 18-9 36-19 47-9 10-24 13-43 11-13-1-26-4-31-13Z" fill="currentColor" opacity=".88"/><path d="M30 78c10-9 26-15 44-16M40 89c14-11 34-17 54-18M28 62c12-12 25-17 40-17" fill="none" stroke="var(--dish-accent, #f4eddf)" stroke-width="3" stroke-linecap="round" opacity=".55"/><path d="M62 37c-6-8 6-11 0-19M84 38c-6-8 6-11 0-19M104 44c-5-7 5-10 0-16" fill="none" stroke="var(--dish-accent, #c96b32)" stroke-width="3" stroke-linecap="round"/><path d="m22 53 12 3-9 7M136 43l-7 10 11 2" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity=".45"/>',
    smoke: '<ellipse cx="80" cy="103" rx="54" ry="8" fill="currentColor" opacity=".13"/><path d="M37 97 42 53h76l5 44H37Z" fill="currentColor" opacity=".88"/><path d="M42 53h76" stroke="currentColor" stroke-width="4"/><path d="M48 68h64v24H48z" fill="var(--dish-accent, #f4eddf)" opacity=".22"/><path d="M58 79c6-3 13-3 19 0M86 79c6-3 12-3 18 0" stroke="var(--dish-accent, #f4eddf)" stroke-width="3" stroke-linecap="round" opacity=".75"/><path d="M61 53c-5-9 7-12 0-21M80 50c-6-10 8-13 0-24M99 53c-5-9 7-12 0-21M113 48c-4-7 6-10 0-18" fill="none" stroke="var(--dish-accent, #c96b32)" stroke-width="3.5" stroke-linecap="round" opacity=".85"/><path d="M54 96V83M106 96V83" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
    cutlet: '<ellipse cx="80" cy="84" rx="62" ry="24" fill="currentColor" opacity=".16"/><ellipse cx="80" cy="82" rx="50" ry="17" fill="var(--dish-accent, #f4eddf)" opacity=".22"/><g fill="currentColor" opacity=".9"><ellipse cx="57" cy="73" rx="21" ry="13"/><ellipse cx="92" cy="68" rx="22" ry="13"/><ellipse cx="108" cy="82" rx="20" ry="12"/><ellipse cx="69" cy="88" rx="21" ry="12"/></g><path d="M42 68c6-7 16-10 26-8M77 62c8-7 19-7 28-2M96 77c7-5 16-5 23-1" fill="none" stroke="var(--dish-accent, #c96b32)" stroke-width="2.8" stroke-linecap="round" opacity=".65"/><path d="M117 43c12 2 18 9 18 18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" opacity=".4"/><path d="M129 35c10 3 15 9 16 17" fill="none" stroke="var(--dish-accent, #c96b32)" stroke-width="2.5" stroke-linecap="round" opacity=".7"/>',
    bake: '<ellipse cx="80" cy="98" rx="58" ry="11" fill="currentColor" opacity=".13"/><path d="M18 66h124v16c0 16-18 23-42 23H60c-24 0-42-7-42-23V66Z" fill="currentColor" opacity=".9"/><path d="M13 66h134" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="M34 66c3-14 14-20 26-15 8-10 24-12 33-3 11-4 24 1 28 13 8-1 16 1 23 5" fill="var(--dish-accent, #f4eddf)" opacity=".32"/><path d="M45 70c8-5 18-5 26 0M84 68c8-4 17-3 24 2" fill="none" stroke="var(--dish-accent, #f4eddf)" stroke-width="3" stroke-linecap="round" opacity=".75"/><path d="M58 45c-5-8 7-11 0-20M82 42c-6-9 7-13 0-22M104 46c-5-8 6-11 0-18" fill="none" stroke="var(--dish-accent, #c96b32)" stroke-width="3.3" stroke-linecap="round"/>',
    fish: '<ellipse cx="80" cy="90" rx="60" ry="18" fill="currentColor" opacity=".13"/><ellipse cx="80" cy="86" rx="54" ry="16" fill="var(--dish-accent, #f4eddf)" opacity=".2"/><path d="M26 80c17-19 42-22 63-11 7-9 17-15 28-17-4 11-4 23 0 34-11-2-21-8-28-17-21 11-46 8-63-11Z" fill="currentColor" opacity=".9"/><circle cx="46" cy="75" r="3" fill="var(--dish-accent, #f4eddf)"/><path d="M44 84c12 7 27 8 42 2M35 54c-5-8 7-11 0-19M62 47c-6-9 7-13 0-22M92 50c-5-8 7-11 0-19" fill="none" stroke="var(--dish-accent, #c96b32)" stroke-width="3.2" stroke-linecap="round"/><path d="M32 88c8-2 16-2 25 0M93 89c8-2 16-2 25 0" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" opacity=".4"/>'
  };
  function dishGlyph(kind) {
    const body = DISH[kind] || DISH.pot;
    return '<svg class="dish-svg" viewBox="0 0 160 120" aria-hidden="true" focusable="false">' + body + '</svg>';
  }

  /* ============ Сезонные постеры ============ */
  function tree(x, baseY, h, snow) {
    // стилизованная ель: три яруса
    const w = h * 0.44;
    let s = '<g transform="translate(' + x + ' ' + baseY + ')">';
    s += '<rect x="-2" y="' + (-h * 0.17) + '" width="4" height="' + (h * 0.2) + '" fill="#122b2b"/>';
    s += '<path d="M0 ' + (-h) + ' L' + (w * 0.42) + ' ' + (-h * 0.6) + ' L' + (w * 0.22) + ' ' + (-h * 0.6) + ' L' + (w * 0.74) + ' ' + (-h * 0.25) + ' L' + (w * 0.42) + ' ' + (-h * 0.25) + ' L' + must(w) + ' 0 L' + (-must(w)) + ' 0 L' + (-w * 0.42) + ' ' + (-h * 0.25) + ' L' + (-w * 0.74) + ' ' + (-h * 0.25) + ' L' + (-w * 0.22) + ' ' + (-h * 0.6) + ' L' + (-w * 0.42) + ' ' + (-h * 0.6) + ' Z" fill="#173e33"/>';
    if (snow) {
      s += '<path d="M0 ' + (-h) + ' L' + (w * 0.42) + ' ' + (-h * 0.6) + ' L' + (w * 0.18) + ' ' + (-h * 0.62) + ' L' + (w * 0.31) + ' ' + (-h * 0.78) + ' L' + (w * 0.12) + ' ' + (-h * 0.76) + ' Z" fill="#e8efea" opacity=".94"/>';
      s += '<path d="M' + (-w * 0.56) + ' ' + (-h * 0.29) + ' L' + (w * 0.56) + ' ' + (-h * 0.29) + ' L' + (w * 0.28) + ' ' + (-h * 0.38) + ' L0 ' + (-h * 0.34) + ' L' + (-w * 0.28) + ' ' + (-h * 0.4) + ' Z" fill="#e8efea" opacity=".8"/>';
      s += '<path d="M' + (-w * 0.82) + ' ' + (-h * 0.05) + ' L' + (w * 0.82) + ' ' + (-h * 0.05) + ' L' + (w * 0.52) + ' ' + (-h * 0.14) + ' L0 ' + (-h * 0.08) + ' L' + (-w * 0.52) + ' ' + (-h * 0.14) + ' Z" fill="#e8efea" opacity=".7"/>';
    }
    s += '</g>';
    return s;
  }
  function must(w) { return (w * 0.9).toFixed(1); }

  function heroArt(season) {
    if (season === 'winter') {
      let stars = '';
      const pts = [[78, 82], [140, 56], [205, 110], [266, 64], [318, 130], [360, 78], [392, 52], [528, 72], [566, 112], [598, 180], [330, 170], [118, 152], [182, 194], [492, 124], [556, 212], [72, 212], [268, 210], [373, 154], [584, 64], [240, 156]];
      pts.forEach(function (p, i) { stars += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + (i % 4 === 0 ? 1.8 : 1.15) + '" fill="#e9e4d1" opacity="' + (i % 3 === 0 ? 0.85 : 0.5) + '"/>'; });
      let treesLeft = '';
      [[72, 455, 160, 0], [104, 470, 120, 0], [138, 462, 185, 0], [176, 478, 115, 0], [205, 486, 145, 0]].forEach(function (t) { treesLeft += tree(t[0], t[1], t[2], t[3]); });
      let treesRight = '';
      [[548, 462, 190, 0], [582, 476, 135, 0], [514, 478, 120, 0], [595, 462, 95, 0], [476, 492, 92, 0]].forEach(function (t) { treesRight += tree(t[0], t[1], t[2], t[3]); });
      return [
        '<svg class="hero-svg" viewBox="0 0 640 640" role="img" aria-label="Зимний вечер на уральском озере: заснеженный лес, лунная дорожка и лунка со снастью">',
        '<defs>',
        '<linearGradient id="wSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b202b"/><stop offset=".55" stop-color="#173744"/><stop offset="1" stop-color="#3c5d67"/></linearGradient>',
        '<linearGradient id="wIce" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9ab9be"/><stop offset=".5" stop-color="#6f9ba5"/><stop offset="1" stop-color="#456f7c"/></linearGradient>',
        '<radialGradient id="wMoon" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff7dd"/><stop offset=".65" stop-color="#eee5cc"/><stop offset="1" stop-color="#d8cfb8"/></radialGradient>',
        '<radialGradient id="wGlow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#f0b368" stop-opacity=".8"/><stop offset=".5" stop-color="#efac5e" stop-opacity=".28"/><stop offset="1" stop-color="#efac5e" stop-opacity="0"/></radialGradient>',
        '<linearGradient id="wSnow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef3ee"/><stop offset="1" stop-color="#b9cfd2"/></linearGradient>',
        '<clipPath id="wClip"><rect x="0" y="0" width="640" height="640" rx="28"/></clipPath>',
        '</defs>',
        '<g clip-path="url(#wClip)">',
        '<rect width="640" height="640" fill="url(#wSky)"/>',
        stars,
        '<circle cx="452" cy="164" r="120" fill="#e8e3ce" opacity=".08"/><circle cx="452" cy="164" r="92" fill="#e8e3ce" opacity=".08"/><circle cx="452" cy="164" r="68" fill="url(#wMoon)"/>',
        '<circle cx="430" cy="146" r="11" fill="#d8cfb8" opacity=".45"/><circle cx="468" cy="183" r="7" fill="#d8cfb8" opacity=".35"/><circle cx="474" cy="143" r="4.5" fill="#d8cfb8" opacity=".3"/>',
        '<path d="M0 402 84 362c36-18 64-10 95-34 35-27 61-40 97-17 37 23 61 48 102 33 46-17 79-59 132-41 41 14 86 25 130 8v130H0Z" fill="#547887"/>',
        '<path d="M0 428c74-24 121-45 180-32 53 12 84 8 129-13 56-26 92-31 142-12 57 21 112 35 189 16v75H0Z" fill="#2c505d"/>',
        '<path d="M0 442c73-25 121-41 185-27 48 11 84 6 123-11 58-25 100-27 152-9 55 19 108 29 180 11v45H0Z" fill="#d4e2e0" opacity=".92"/>',
        '<path d="M0 470c98 16 191-6 277-12 96-7 221 27 363-2v192H0Z" fill="url(#wIce)"/>',
        '<path d="M0 470c98 16 191-6 277-12 96-7 221 27 363-2" fill="none" stroke="#eef4ef" stroke-width="5" opacity=".7"/>',
        '<g fill="none" stroke="#dcebea" stroke-linecap="round" opacity=".5"><path d="M71 528c65-9 112 6 167 30M250 566c62-29 113-33 190-14M430 508c49 13 95 6 148-12M161 492c24 8 43 10 74 6M393 591c48-10 95-7 139 4" stroke-width="2"/><path d="M324 501c21 17 46 24 83 22M287 540l-19 22M510 547l24 18M99 571l-17 14" stroke-width="1.4" opacity=".6"/></g>',
        '<ellipse cx="388" cy="562" rx="50" ry="81" fill="#15333d" opacity=".14"/>',
        treesLeft, treesRight,
        '<path d="M0 0h145c-12 70-70 99-106 136C15 160 10 210 0 245Z" fill="#102a32" opacity=".62"/>',
        '<path d="M640 0h-120c2 69 48 107 83 144 29 31 38 85 37 130Z" fill="#102a32" opacity=".5"/>',
        '<ellipse cx="365" cy="553" rx="48" ry="15" fill="#0c2028"/><ellipse cx="365" cy="550" rx="44" ry="11" fill="#d6e7e5"/><ellipse cx="365" cy="552" rx="31" ry="8" fill="#102a34"/><path d="M346 550c10-3 26-3 38 0" fill="none" stroke="#4f7d89" stroke-width="1.5" opacity=".7"/>',
        '<g>',
        '<rect x="445" y="505" width="64" height="36" rx="7" fill="#203d47"/><rect x="445" y="505" width="64" height="10" rx="5" fill="#e7ac63" opacity=".85"/>',
        '<circle cx="525" cy="524" r="62" fill="url(#wGlow)"/><rect x="510" y="504" width="30" height="38" rx="7" fill="#e9b36b"/><rect x="506" y="500" width="38" height="8" rx="4" fill="#17313b"/><path d="M519 514h12v15h-12z" fill="#fff0cf" opacity=".8"/>',
        '<path d="M546 500c-45-20-104-48-132-94" fill="none" stroke="#152e36" stroke-width="3" stroke-linecap="round"/><path d="M416 405c-11 3-17 10-18 21" fill="none" stroke="#152e36" stroke-width="2" stroke-linecap="round"/><path d="M397 426v40" stroke="#e8e3d1" stroke-width="1.4"/><path d="M390 427h14l-3 12h-8Z" fill="#d16a2c"/>',
        '</g>',
        '<path d="M0 607c95-27 179-22 259-11 101 14 196 11 381-19v63H0Z" fill="url(#wSnow)"/>',
        '<path d="M0 627c98-16 193-10 306 0 95 8 207 1 334-22v35H0Z" fill="#f2f5ef" opacity=".75"/>',
        '<g fill="#f1f4ed" opacity=".7"><circle cx="92" cy="420" r="2"/><circle cx="151" cy="364" r="1.6"/><circle cx="236" cy="432" r="2.2"/><circle cx="308" cy="386" r="1.6"/><circle cx="348" cy="334" r="1.8"/><circle cx="480" cy="392" r="1.6"/><circle cx="567" cy="338" r="2.1"/><circle cx="605" cy="436" r="1.8"/><circle cx="560" cy="590" r="2"/><circle cx="189" cy="590" r="1.6"/><circle cx="68" cy="530" r="1.7"/><circle cx="300" cy="500" r="1.5"/></g>',
        '</g>',
        '<rect x="1" y="1" width="638" height="638" rx="28" fill="none" stroke="#e9e4d1" stroke-opacity=".22" stroke-width="2"/>',
        '</svg>'
      ].join('');
    }

    // Лето
    let trees = '';
    [[62, 438, 152], [92, 452, 110], [126, 443, 168], [160, 457, 104], [191, 465, 128]].forEach(function (t) { trees += tree(t[0], t[1], t[2], false); });
    let treesR = '';
    [[548, 450, 170], [582, 466, 130], [520, 466, 112], [600, 454, 100], [480, 482, 82]].forEach(function (t) { treesR += tree(t[0], t[1], t[2], false); });
    return [
      '<svg class="hero-svg" viewBox="0 0 640 640" role="img" aria-label="Летний закат на уральской реке: сосновый лес, лодка и поплавок">',
      '<defs>',
      '<linearGradient id="sSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f1ddbc"/><stop offset=".48" stop-color="#eec89e"/><stop offset="1" stop-color="#d89463"/></linearGradient>',
      '<linearGradient id="sLake" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4b8a8a"/><stop offset=".5" stop-color="#2f6e74"/><stop offset="1" stop-color="#1c4e57"/></linearGradient>',
      '<linearGradient id="sFar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9aae91"/><stop offset="1" stop-color="#6e8b78"/></linearGradient>',
      '<clipPath id="sClip"><rect x="0" y="0" width="640" height="640" rx="28"/></clipPath>',
      '</defs>',
      '<g clip-path="url(#sClip)">',
      '<rect width="640" height="640" fill="url(#sSky)"/>',
      '<circle cx="458" cy="156" r="122" fill="#e9a15c" opacity=".16"/><circle cx="458" cy="156" r="94" fill="#e9a15c" opacity=".16"/><circle cx="458" cy="156" r="68" fill="#e07a3e"/>',
      '<g fill="none" stroke="#b87846" stroke-width="1.2" opacity=".42"><path d="M40 80c75-14 120 18 195 5M330 70c79-9 153 2 252-22M20 142c58 10 95-8 150-5M490 104c48-15 82-8 126-18M78 208c38 8 75 3 112-6M438 232c57-8 108 6 164-5"/></g>',
      '<g fill="#3f6454" opacity=".65"><path d="M0 360c66-36 123-28 172-70 31-26 58-25 88 4 35 34 63 29 100 12 43-20 86-16 122-45 32-26 61-22 88 2 28 24 46 24 70 14v100H0Z"/><path d="M352 304c22-18 44-20 66-9 20 10 37 8 56-2v58h-122Z"/></g>',
      '<path d="M0 398c62-23 113-37 177-30 58 6 98-16 143-24 58-10 105 21 160 6 64-17 107-9 160 3v105H0Z" fill="url(#sFar)"/>',
      '<path d="M0 420c79-11 127-27 188-17 53 9 87 5 126-8 56-19 108-1 163 2 55 3 104-8 163-16v167H0Z" fill="#c9d2b4" opacity=".45"/>',
      '<path d="M0 458c89 7 158-11 246-5 99 8 201 24 394-7v194H0Z" fill="url(#sLake)"/>',
      '<path d="M0 458c89 7 158-11 246-5 99 8 201 24 394-7" fill="none" stroke="#f5e6c7" stroke-width="4" opacity=".55"/>',
      '<g fill="#f5d7a5" opacity=".65"><ellipse cx="458" cy="492" rx="34" ry="4"/><ellipse cx="448" cy="516" rx="46" ry="4"/><ellipse cx="468" cy="545" rx="60" ry="4"/><ellipse cx="450" cy="580" rx="78" ry="4"/><ellipse cx="462" cy="612" rx="64" ry="3"/></g>',
      '<g fill="none" stroke="#c5dfd5" stroke-width="1.7" stroke-linecap="round" opacity=".35"><path d="M44 510c33-8 63-7 94 1M154 566c47-12 90-8 132 4M310 532c34-6 67-5 99 2M96 592c58-11 105-5 154 4M517 522c24-5 48-4 74 2"/></g>',
      '<ellipse cx="340" cy="475" rx="70" ry="7" fill="#173e33" opacity=".18"/>',
      treesR, trees,
      '<g>',
      '<path d="M259 468c23 16 78 18 111 1l-15 23c-18 10-64 10-83-1l-13-23Z" fill="#173e33"/>',
      '<path d="M276 476c26 8 57 8 80-1" fill="none" stroke="#d9a15e" stroke-width="3" opacity=".7"/>',
      '<path d="M307 465V440" stroke="#173e33" stroke-width="3"/><circle cx="307" cy="438" r="8" fill="#173e33"/><path d="M307 445c25-24 54-42 91-52" fill="none" stroke="#173e33" stroke-width="2.2" stroke-linecap="round"/><path d="M398 393c-7 12-9 26-4 38" fill="none" stroke="#f4e7cf" stroke-width="1.3"/><path d="M390 383h10l-2 12h-6Z" fill="#d16a2c"/><circle cx="395" cy="381" r="2.2" fill="#f5efe1"/>',
      '</g>',
      '<g fill="#15392f"><path d="M0 610c57-24 94-38 145-33 39 4 70 18 95 39 20 17 39 24 67 24H0Z"/><path d="M640 616c-48-26-103-35-153-18-31 11-52 24-72 42h225Z"/></g>',
      '<g fill="none" stroke="#173e33" stroke-width="2.4" stroke-linecap="round"><path d="M44 609c10-27 9-52 5-74M68 606c-2-29 6-52 18-71M88 611c9-24 8-43 3-61M566 607c-5-25 2-45 11-65M590 612c8-26 13-38 26-53M608 609c-2-19 1-36 8-51"/></g>',
      '<g fill="#d9a15e"><ellipse cx="48" cy="536" rx="3.2" ry="9"/><ellipse cx="84" cy="548" rx="3" ry="8"/><ellipse cx="576" cy="546" rx="3.2" ry="9"/><ellipse cx="614" cy="560" rx="3" ry="8"/></g>',
      '<g fill="#f7e6c6" opacity=".8"><circle cx="118" cy="120" r="2"/><circle cx="223" cy="86" r="1.5"/><circle cx="300" cy="140" r="2"/><circle cx="532" cy="66" r="2.2"/><circle cx="586" cy="188" r="1.6"/><circle cx="164" cy="256" r="1.6"/><circle cx="520" cy="256" r="1.5"/></g>',
      '<g fill="none" stroke="#285353" stroke-width="2" stroke-linecap="round" opacity=".7"><path d="M270 550c32-9 64-8 93 1M460 572c23-6 46-5 69 1"/></g>',
      '</g>',
      '<rect x="1" y="1" width="638" height="638" rx="28" fill="none" stroke="#173e33" stroke-opacity=".25" stroke-width="2"/>',
      '</svg>'
    ].join('');
  }

  window.UlovArt = {
    icon: icon,
    fish: fish,
    baitGlyph: baitGlyph,
    dishGlyph: dishGlyph,
    heroArt: heroArt
  };
})();
