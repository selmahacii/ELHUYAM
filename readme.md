# ELHUYAM

An online shop for modest fashion, from the first look to the tracked parcel.

<img src=".github/assets/poster.svg" width="100%" alt="ELHUYAM. An online shop for modest fashion, from the first look to the tracked parcel. Browse by category, choose a size and a colour. Order from the cart, with an address and a delivery price. Follow the order with its number, with or without an account.">

## How it works

1. Browse by category, choose a size and a colour.
2. Order from the cart, with an address and a delivery price.
3. Follow the order with its number, with or without an account.

## What is inside

- Shop, categories, wishlist, cart, checkout, order tracking
- Customer accounts and reviews
- Admin: products and variants, orders, customers, coupons, delivery prices, home page images, treasury

## Good to know

You need your own database, image storage and e-mail settings to run it.

## Run it

```bash
npm install
# create .env with DATABASE_URL (PostgreSQL), AUTH_SECRET and CLOUDINARY_URL
npx prisma db push
npm run dev        # http://localhost:3001
```

These commands come from the project files. They have not been tested again for this page.

## Built with

Next.js, Prisma, PostgreSQL, Auth.js, Cloudinary, Tailwind CSS.

## Licence

See [LICENSE](LICENSE).

---

Made by [Selma Haci](https://github.com/selmahacii).
