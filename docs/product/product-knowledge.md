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

1. The customer opens the website.
2. The customer selects Gurame Fish.
3. The customer enters how many kilograms they want to buy.
4. The website opens WhatsApp with a formatted message.
5. The purchase conversation and transaction continue outside the website.

The customer does not complete a transaction on the website. Opening WhatsApp does not record a sale or automatically decrease inventory.

## Product information

Admins maintain the following information for the fish offered for sale:

- Product name.
- Description.
- Price per kilogram.
- Average number of fish per kilogram.
- Other general product information, with the details still to be specified.

Admins also maintain how much stock is available for the product.

## Transactions

When a transaction occurs, an admin records it in the application with these values:

| Information         | Description                                                     |
| ------------------- | --------------------------------------------------------------- |
| Transaction date    | Date of the sale.                                               |
| Number of fish sold | Actual number of fish sold.                                     |
| Weight of fish sold | Actual weight sold in kilograms.                                |
| Cash inflow         | Amount for the fish sold, matching weight × price per kilogram. |
| Price per kilogram  | Price used for the transaction.                                 |
| Pickup method       | Pick up at store, COD, or deliver.                              |

Cash inflow must equal the weight sold in kilograms multiplied by the transaction's price per kilogram. Recording the transaction automatically decreases inventory.

## Harvests

During harvest time, an admin records:

- Harvest date.
- Number of fish harvested.
- Weight of fish harvested.

Recording a harvest does **not** automatically increase available product inventory. The admin adjusts available stock separately.

## Inventory

The admin controls the quantity available for sale. Inventory changes cover:

- Manual stock adjustments, including making harvested fish available for sale.
- Fish deaths.
- Corrections to stock quantities.
- Automatic stock decreases when transactions are recorded.

Harvest records describe what was harvested; available inventory describes what the admin makes available for sale. Recording one does not automatically update the other.

## Details still to clarify

- Whether available inventory is tracked by fish count, kilograms, or both, and how manual adjustments are recorded.
- The WhatsApp destination and formatted message.
- Currency, weight precision, and whether cash inflow is calculated or entered and checked.
- Additional general product information and the operational meaning of COD and deliver.

These details remain undecided and are not additional requirements.

---

[Documentation index](../README.md)
