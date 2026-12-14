/**
 * Automatic UK Summer Bank Holiday Date Calculator (England & Wales)
 *
 * The Everdon Grand Fete takes place every year at 2pm on the
 * UK August Bank Holiday Monday (the last Monday of August).
 *
 * This script calculates the upcoming Fete date using UK time (Europe/London):
 *  - Up to and including the day of this year's Fete, it shows this year's date.
 *  - Starting the day after the Fete, it automatically advances to next year's date.
 */
(function () {
	"use strict";

	function getOrdinal(day) {
		var mod100 = day % 100;
		if (mod100 >= 11 && mod100 <= 13) return day + "th";
		switch (day % 10) {
			case 1: return day + "st";
			case 2: return day + "nd";
			case 3: return day + "rd";
			default: return day + "th";
		}
	}

	/**
	 * Returns { year, month: 8, day } for the last Monday of August in `year`.
	 */
	function getLastMondayOfAugust(year) {
		// Date.UTC(year, 7, 31) is 31 August (month is 0-indexed)
		var aug31 = new Date(Date.UTC(year, 7, 31));
		var dow = aug31.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
		var offsetToMonday = (dow + 6) % 7;
		return { year: year, month: 8, day: 31 - offsetToMonday };
	}

	/**
	 * Returns today's calendar date { year, month, day } in Europe/London time.
	 */
	function getTodayInUK(now) {
		var date = now || new Date();
		try {
			var parts = new Intl.DateTimeFormat("en-GB", {
				timeZone: "Europe/London",
				year: "numeric",
				month: "2-digit",
				day: "2-digit"
			}).formatToParts(date);
			var map = {};
			for (var i = 0; i < parts.length; i++) {
				map[parts[i].type] = parseInt(parts[i].value, 10);
			}
			return { year: map.year, month: map.month, day: map.day };
		} catch (e) {
			return {
				year: date.getFullYear(),
				month: date.getMonth() + 1,
				day: date.getDate()
			};
		}
	}

	function compareDates(a, b) {
		if (a.year !== b.year) return a.year - b.year;
		if (a.month !== b.month) return a.month - b.month;
		return a.day - b.day;
	}

	/**
	 * Computes the next Everdon Fete date (or today's date if today IS Fete day).
	 */
	function getNextFeteDate(now) {
		var today = getTodayInUK(now);
		var thisYearFete = getLastMondayOfAugust(today.year);
		if (compareDates(today, thisYearFete) <= 0) {
			return thisYearFete;
		}
		return getLastMondayOfAugust(today.year + 1);
	}

	function formatFeteDate(fete, format) {
		var ord = getOrdinal(fete.day);
		switch (format) {
			case "full":
				// Matches original heading style: "Monday August 31st 2026"
				return "Monday August " + ord + " " + fete.year;
			case "day-month-year":
				// e.g. "30th August 2027"
				return ord + " August " + fete.year;
			case "year":
				return String(fete.year);
			default:
				return "Monday August " + ord + " " + fete.year;
		}
	}

	function updateFeteDates() {
		var fete = getNextFeteDate();
		var nodes = document.querySelectorAll("[data-fete-date]");
		for (var i = 0; i < nodes.length; i++) {
			var fmt = nodes[i].getAttribute("data-fete-date") || "full";
			nodes[i].textContent = formatFeteDate(fete, fmt);
		}
	}

	// Expose helper for testing/debugging
	window.EverdonFeteDate = {
		getLastMondayOfAugust: getLastMondayOfAugust,
		getNextFeteDate: getNextFeteDate,
		formatFeteDate: formatFeteDate,
		updateFeteDates: updateFeteDates
	};

	if (document.readyState === "loading") {
		document.addEventListener("DOMContentLoaded", updateFeteDates);
	} else {
		updateFeteDates();
	}
})();
