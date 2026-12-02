// Official dish cutouts and illustrated counter props used at measured chart positions.
const dish = (body: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 64 64" stroke="#4c2418" stroke-width="2" stroke-linejoin="round">${body}</svg>`)}`;
export const serviceArt = {
  chicken: '/decorative/orange-chicken/oc-bowl-orange.webp',
  beef: '/decorative/orange-chicken/oc-bowl-beijing.webp',
  family: '/decorative/orange-chicken/oc-family-carton.webp',
  cookie: '/decorative/orange-chicken/oc-cookie-wrapper.webp',
  chef: '/decorative/orange-chicken/oc-chef-andy.webp',
  receipt: '/decorative/orange-chicken/oc-price-ticket.webp',
  sample: '/decorative/orange-chicken/oc-sample-pick.webp',
  illustratedReceipt: dish(
    '<path d="M14 6h37v51l-5-3-5 4-5-3-5 3-5-3-6 3-6-4Z" fill="#fff1c7"/><path d="M21 16h23m-23 7h16m-16 9h22m-22 7h13" stroke="#8d4125" stroke-width="3"/><circle cx="41" cy="44" r="7" fill="#d64c22"/><path d="m37 44 3 3 5-7" stroke="#fff1c7" fill="none"/>',
  ),
  illustratedSample: dish(
    '<path d="m7 56 44-49 5 3-46 48Z" fill="#f7d38f"/><path d="M14 33q-1-10 8-13 11-6 17 2l3 11-7 12-14-1Z" fill="#ef801f"/><path d="m20 29 11-5m0 12 7-6" stroke="#ffd68b" stroke-width="3"/>',
  ),
};
