"""Generate a synthetic bank statement for the demo (Oct-Nov 2026).

Every name, number and email here is fake. Usage:
    python scripts/make_sample_csv.py > sample_data/transactions.csv
"""
import csv
import random
import sys

random.seed(26)
ACCOUNT = "50100234567"          # fake, 11 digits
EMAIL = "riya.sharma@example.com"  # fake

MONTHLY = [
    # (day, description, amount, type)
    (1, "SALARY CR ACME TECHNOLOGIES PVT LTD", 68250, "credit"),
    (3, "NEFT TO LANDLORD RENT NOV", 18000, "debit"),
    (6, "BESCOM ELECTRICITY BILL", 1840, "debit"),
    (9, "AIRTEL BROADBAND", 799, "debit"),
    (12, "JIO PREPAID RECHARGE", 299, "debit"),
    (15, "NETFLIX SUBSCRIPTION", 649, "debit"),
    (5, "HDFC CREDIT CARD BILL EMI", 3200, "debit"),
]
VARIABLE = [
    # (description options, count range, amount range)
    (["SWIGGY ORDER", "ZOMATO ORDER"], (16, 19), (380, 900)),
    (["BIGBASKET", "BLINKIT", "ZEPTO", "DMART"], (8, 10), (450, 1900)),
    (["AMAZON PAY", "FLIPKART", "MYNTRA"], (6, 8), (499, 2800)),
    (["UBER TRIP", "OLA CABS", "NAMMA METRO", "HPCL PETROL"], (9, 12), (90, 1200)),
    (["STARBUCKS", "TOIT RESTAURANT", "DOMINOS PIZZA"], (3, 4), (350, 1800)),
    (["APOLLO PHARMACY"], (1, 2), (180, 900)),
    (["UPI TO RAHUL K", "UPI TO MOM"], (2, 3), (500, 3000)),
]


def rows_for(month: str):
    rows = [(f"{month}-{d:02d}", desc, amt, t) for d, desc, amt, t in MONTHLY]
    for options, (lo, hi), (amin, amax) in VARIABLE:
        for _ in range(random.randint(lo, hi)):
            day = random.randint(1, 28)
            ref = random.randint(100000, 999999)
            rows.append((f"{month}-{day:02d}", f"{random.choice(options)} {ref}", random.randint(amin, amax), "debit"))
    return sorted(rows)


def main():
    w = csv.writer(sys.stdout)
    w.writerow(["date", "description", "amount", "type", "account_number", "email", "balance"])
    balance = 41250.0
    for month in ["2026-10", "2026-11"]:
        for date, desc, amt, t in rows_for(month):
            balance += amt if t == "credit" else -amt
            w.writerow([date, desc, amt, "CR" if t == "credit" else "DR", ACCOUNT, EMAIL, f"{balance:.2f}"])


if __name__ == "__main__":
    main()
