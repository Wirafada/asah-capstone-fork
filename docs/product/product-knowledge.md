# Product knowledge

## What the application is about

The application supports a business selling gurame fish by kilogram. Customers browse the product and start a purchase conversation through WhatsApp. Admins use a dashboard to maintain product information and inventory, record harvests, and record transactions.

This document contains the confirmed product knowledge. It describes the business, without defining the technical implementation.

## Users

| User     | Role                                                                                                                              |
| -------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Customer | View the product, enter the desired kilograms, and continue the purchase conversation on WhatsApp.                                |
| Admin    | Maintain the product and available stock, record transactions and harvests, and adjust inventory for fish deaths and corrections. |

## Customer flow

1. The customer opens the website and sees the live available weight (`kg`), price per kilogram (`IDR`), and product details for Gurame Fish.
2. The customer enters how many kilograms they want to buy (and optionally their name and preferred pickup method) to see an instant estimated price and estimated fish count.
3. The website opens WhatsApp (using the Admin-configured store WhatsApp number) with a pre-formatted Bahasa Indonesia order message—or a stock-availability inquiry message when available stock is `0 kg`.
4. The purchase conversation, actual fish weighing, and payment continue outside the website.

The customer does not complete a transaction on the website. Opening WhatsApp does not record a sale or automatically decrease inventory.

## Product information

For the MVP, the business offers a single primary Gurame product (backed by an extensible product structure so future size grades or variants can be added later). Admins maintain:

- Product name and description.
- Price per kilogram in whole Indonesian Rupiah (`IDR`).
- Average number of fish per kilogram (used for customer fish-count estimates).
- Minimum order weight (`kg`) and low-stock alert threshold (`kg`).
- Product image URL (with a built-in Gurame photo fallback).
- Store WhatsApp number, store address, and operating hours.

Admins also control how much sellable stock is available for the product through inventory movements.

## Transactions

When a transaction occurs, an admin records it in the application with these values:

| Information         | Description                                                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Transaction date    | Date of the sale.                                                                                                         |
| Number of fish sold | Actual integer headcount of fish sold.                                                                                    |
| Weight of fish sold | Actual weighed kilograms sold (`0.01 kg` precision).                                                                      |
| Price per kilogram  | Whole-Rupiah (`IDR`) price per kg, pre-filled from the current product price and editable per deal.                       |
| Cash inflow         | Whole-Rupiah (`IDR`) amount automatically calculated on the server as `ROUND(berat_kg × harga_per_kg_rp)`.                |
| Pickup method       | `Ambil di Lokasi` (buyer collects at pond/store), `COD` (cash paid upon delivery handover), or `Diantar` (sent to buyer). |
| Buyer name & notes  | Optional customer name and transaction notes (also used to generate a 1-click WhatsApp receipt summary).                  |

Recording a transaction automatically decreases sellable inventory (`berat_kg` and `jumlah_ekor`) and fails if either exceeds current available stock—requiring the admin to restock or apply a stock correction first. If an admin records a transaction by mistake, the transaction can be **voided** with a reason, which excludes it from revenue totals and automatically restores the deducted stock via a reversal entry.

## Harvests

During harvest time, an admin records a standalone operational harvest note:

- Harvest date.
- Number of fish harvested.
- Weight of fish harvested (`0.01 kg` precision).
- Optional pond/source location and sorting/condition notes.

Recording, editing, or deleting a harvest records who logged and last updated the entry, and never automatically increases or changes available product inventory. Admins may open a manual restock form from a harvest record as a convenience—pre-filling the harvest reference (`id_panen`) and entering only the sorted fish quantity and weight that are actually ready for sale (enforced not to exceed the referenced harvest's totals)—and cancelling or closing that dialog returns cleanly to Harvests without changing stock.

## Inventory

Available sellable inventory is tracked in **both kilograms (`0.01 kg` precision) and live fish count**, strictly enforced to stay non-negative (`>= 0`). Every stock change is recorded in an auditable movement history covering:

- **Restock**: Manual stock additions, such as releasing sorted harvested fish for sale.
- **Mortality**: Deductions for fish deaths (used to monitor tank health and estimated revenue loss).
- **Correction**: Signed manual adjustments to reconcile weight growth/shrinkage or counting differences, accompanied by a note.
- **Sale**: Automatic stock deductions when transactions are recorded.
- **Void reversal**: Automatic stock restorations when a mistaken transaction is voided.

Harvest records describe what was harvested from the pond; available inventory describes what the admin explicitly makes available for sale. Recording one never automatically mutates the other.

---

- [Development phases and project success roadmap](development-phases.md)
- [Documentation index](../README.md)
