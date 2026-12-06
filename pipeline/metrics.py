"""Measures shown on the site, with plain-language labels and definitions.

`id` is the site's metric id; MEASURE_TABLE_KEYS maps it to the column name
produced by extract_salary_report.py. Units: usd, usd_per_ch, pct.
"""

SOURCE = "ICCB Annual Salary Report"

CLASS = "Pay by job classification"

METRICS = [
    {
        "id": "college_president_salary", "family": CLASS,
        "label": "College president salary",
        "title": "Annual salary of the college president",
        "short": "college president's salary",
        "unit": "usd", "adjust": True, "source": SOURCE,
        "definition": "Salary of the person who heads a college. In one-college districts this is the president, who is also the district's chief executive "
                      "(ICCB's \"district executive officer\"). City Colleges of Chicago and Illinois Eastern have a chancellor over several colleges, "
                      "each with its own president; for them this is the average salary of those college presidents (ICCB's \"chief campus administrator\"), "
                      "so each district is compared head-of-college to head-of-college. Base salary only.",
    },
    {
        "id": "president_salary", "family": CLASS,
        "label": "District chief executive salary (president or chancellor)",
        "title": "Annual salary of the district's chief executive: the president, or the chancellor in multi-college districts",
        "short": "district chief executive's salary",
        "unit": "usd", "adjust": True, "source": SOURCE,
        "definition": "Annual salary of the district's chief executive officer, as reported to ICCB: the president in one-college districts, "
                      "the chancellor at City Colleges of Chicago and Illinois Eastern. Base salary only; deferred compensation, housing, car and other benefits are not included.",
    },
    {
        "id": "admin_avg", "family": CLASS,
        "label": "Administrators: average salary",
        "title": "Average contractual base salary, administrative staff",
        "short": "average administrator salary",
        "unit": "usd", "adjust": True, "source": SOURCE,
        "definition": "Average contractual base salary of all full-time administrative staff, including the president. Mostly 12-month contracts.",
    },
    {
        "id": "prof_avg_12mo", "family": CLASS,
        "label": "Professional staff: average salary (12-month)",
        "title": "Average contractual base salary, other (nonteaching) professional staff, 12-month contracts",
        "short": "average professional staff salary",
        "unit": "usd", "adjust": True, "source": SOURCE,
        "definition": "Average contractual base salary of full-time nonteaching professional staff on 12-month contracts: professional and technical, "
                      "academic support and supervisory staff who are not administrators. This is the group ICCB uses in its Data Book.",
    },
    {
        "id": "classified_total_paid", "family": CLASS,
        "label": "Support (classified) staff: average total pay",
        "title": "Average total salary actually paid, full-time classified (support) staff",
        "short": "average support staff pay",
        "caveat": {"from_fy": 2023, "text": "ICCB's total-pay figures drop statewide in FY2023 even though base salaries kept rising: average total pay fell from $113,717 to $107,760 for full-time faculty and from $47,169 to $44,933 for support staff, and faculty extra pay fell from 35.5% to 26.9% of base. ICCB gives no explanation, so changes from FY2022 to FY2023 or later may reflect a change in reporting rather than real pay cuts."},
        "unit": "usd", "adjust": True, "source": SOURCE,
        "definition": "Average total salary actually paid over the fiscal year to full-time classified staff, such as clerical, maintenance, "
                      "security and technical support staff. ICCB publishes no contractual base salary for this group, so this is total pay, "
                      "including any overtime, and it is reported one year later than the other groups.",
    },
    {
        "id": "ft_avg_9mo", "family": "Full-time faculty pay",
        "label": "Average base salary (9-month)",
        "title": "Average contractual base salary, full-time faculty, 9-month contracts",
        "short": "average full-time faculty base salary",
        "unit": "usd", "adjust": True, "source": SOURCE,
        "definition": "Average academic-year contractual base salary of full-time teaching faculty on 9-month contracts. "
                      "Excludes overload and extra-duty pay. Averages shift when senior faculty retire or new faculty are hired.",
    },
    {
        "id": "ft_median_9mo", "family": "Full-time faculty pay",
        "label": "Median base salary (9-month)",
        "title": "Median contractual base salary, full-time faculty, 9-month contracts",
        "short": "median full-time faculty base salary",
        "unit": "usd", "adjust": True, "source": SOURCE,
        "definition": "Middle base salary of full-time teaching faculty on 9-month contracts. Less affected by a few very high or low salaries.",
    },
    {
        "id": "sched_ma_min", "family": "Salary schedule",
        "label": "Schedule: master's, starting (MA+0)",
        "title": "Salary schedule, master's degree, no additional hours, no experience",
        "short": "starting salary with a master's degree",
        "unit": "usd", "adjust": True, "source": SOURCE,
        "definition": "Base salary on the college's salary schedule for a new full-time faculty member with a master's degree, "
                      "no hours beyond it and no experience. From the schedule, not from salaries actually paid.",
    },
    {
        "id": "sched_ma_5yr", "family": "Salary schedule",
        "label": "Schedule: master's, 5 years (MA+0)",
        "title": "Salary schedule, master's degree, no additional hours, 5 years' experience",
        "short": "schedule salary for a master's degree with 5 years' experience",
        "unit": "usd", "adjust": True, "source": SOURCE,
        "definition": "Schedule salary for a master's degree with no additional hours and 5 years' experience.",
    },
    {
        "id": "sched_ma_max_5yr", "family": "Salary schedule",
        "label": "Schedule: master's max hours, 5 years",
        "title": "Salary schedule, master's degree, maximum hours, 5 years' experience",
        "short": "schedule salary for a master's degree with maximum hours and 5 years' experience",
        "unit": "usd", "adjust": True, "source": SOURCE,
        "definition": "Schedule salary for a master's degree in the highest credit-hour lane, with 5 years' experience.",
    },
    {
        "id": "sched_doc_max", "family": "Salary schedule",
        "label": "Schedule: top salary (doctorate, max)",
        "title": "Salary schedule, highest salary: doctorate, maximum hours and experience",
        "short": "top-of-schedule salary",
        "unit": "usd", "adjust": True, "source": SOURCE,
        "definition": "The highest salary on the schedule: doctorate, maximum hours, maximum experience.",
    },
    {
        "id": "raise_pct", "family": "Full-time faculty pay",
        "label": "Average raise, teaching faculty",
        "title": "Mean percentage salary increase, teaching faculty (9 and 12 months)",
        "short": "average faculty raise",
        "unit": "pct", "adjust": False, "source": SOURCE,
        "definition": "Mean percentage increase in contractual base salary for continuing faculty employed in the same group for all of the prior year. "
                      "Includes step and lane movement as well as across-the-board raises.",
    },
    {
        "id": "total_paid", "family": "Total pay and overload",
        "label": "Average total pay incl. overload",
        "title": "Average total salary actually paid to full-time faculty, including overload and extra assignments",
        "short": "average total pay for full-time faculty",
        "caveat": {"from_fy": 2023, "text": "ICCB's total-pay figures drop statewide in FY2023 even though base salaries kept rising: average total pay fell from $113,717 to $107,760 for full-time faculty and from $47,169 to $44,933 for support staff, and faculty extra pay fell from 35.5% to 26.9% of base. ICCB gives no explanation, so changes from FY2022 to FY2023 or later may reflect a change in reporting rather than real pay cuts."},
        "unit": "usd", "adjust": True, "source": SOURCE,
        "definition": "Average total salary actually paid to full-time faculty (9 and 12 months) over the fiscal year, including all overloads and extra assignments. "
                      "ICCB publishes this one year later than base salaries.",
    },
    {
        "id": "extra_pay_pct", "family": "Total pay and overload",
        "label": "Extra pay as % of base",
        "title": "Overload and extra-assignment pay as a percentage of base salary, full-time faculty",
        "short": "extra pay as a share of base salary",
        "caveat": {"from_fy": 2023, "text": "ICCB's total-pay figures drop statewide in FY2023 even though base salaries kept rising: average total pay fell from $113,717 to $107,760 for full-time faculty and from $47,169 to $44,933 for support staff, and faculty extra pay fell from 35.5% to 26.9% of base. ICCB gives no explanation, so changes from FY2022 to FY2023 or later may reflect a change in reporting rather than real pay cuts."},
        "unit": "pct", "adjust": False, "source": SOURCE,
        "definition": "Average total salary paid minus average contractual base salary, as a percentage of base salary.",
    },
    {
        "id": "pt_rate_ch", "family": "Part-time and overload rates",
        "label": "Adjunct rate per credit hour",
        "title": "Average part-time faculty pay per semester credit hour",
        "short": "adjunct pay per credit hour",
        "unit": "usd_per_ch", "adjust": True, "source": SOURCE,
        "definition": "Average rate paid to part-time faculty per semester credit hour taught.",
    },
    {
        "id": "overload_rate_ch", "family": "Part-time and overload rates",
        "label": "Overload rate per credit hour",
        "title": "Full-time faculty overload rate per semester credit hour, academic year",
        "short": "overload rate per credit hour",
        "unit": "usd_per_ch", "adjust": True, "source": SOURCE,
        "definition": "Rate paid to full-time faculty per semester credit hour of overload teaching during the academic year.",
    },
    {
        "id": "summer_rate_ch", "family": "Part-time and overload rates",
        "label": "Summer rate per credit hour",
        "title": "Full-time faculty rate per semester credit hour, summer term",
        "short": "summer rate per credit hour",
        "unit": "usd_per_ch", "adjust": True, "source": SOURCE,
        "definition": "Rate paid to full-time faculty per semester credit hour taught in the summer term.",
    },
]

MEASURE_TABLE_KEYS = {m["id"]: m["id"] for m in METRICS}
