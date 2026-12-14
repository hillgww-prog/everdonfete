/**
 * Everdon Fete — Site Interactions
 * 1. Mobile navigation toggle (Book Lite responsive menu)
 * 2. Lightweight zero-dependency photo lightbox (replaces WordPress Simple Lightbox)
 */
(function () {
	"use strict";

	// 1. Mobile menu toggle
	function initMenu() {
		var nav = document.getElementById("site-navigation");
		var btn = document.getElementById("menu-toggle");
		if (!nav || !btn) return;

		btn.addEventListener("click", function () {
			var expanded = nav.classList.toggle("toggled-on");
			btn.setAttribute("aria-expanded", expanded ? "true" : "false");
		});
	}

	// 2. Lightweight Lightbox
	function initLightbox() {
		var triggers = Array.prototype.slice.call(
			document.querySelectorAll("a[data-lightbox]")
		);
		if (!triggers.length) return;

		// Build overlay once
		var overlay = document.createElement("div");
		overlay.className = "slb-overlay";
		overlay.setAttribute("role", "dialog");
		overlay.setAttribute("aria-modal", "true");
		overlay.setAttribute("aria-label", "Image viewer");
		overlay.innerHTML =
			'<button type="button" class="slb-btn slb-prev" aria-label="Previous image">&#10094;</button>' +
			'<div class="slb-frame">' +
				'<img class="slb-img" src="" alt="">' +
				'<div class="slb-bar">' +
					'<span class="slb-counter"></span>' +
					'<button type="button" class="slb-close" aria-label="Close">&times;</button>' +
				'</div>' +
			'</div>' +
			'<button type="button" class="slb-btn slb-next" aria-label="Next image">&#10095;</button>';
		document.body.appendChild(overlay);

		var imgEl = overlay.querySelector(".slb-img");
		var counterEl = overlay.querySelector(".slb-counter");
		var prevBtn = overlay.querySelector(".slb-prev");
		var nextBtn = overlay.querySelector(".slb-next");
		var closeBtn = overlay.querySelector(".slb-close");

		var currentGroup = [];
		var currentIndex = 0;

		function showImage(index) {
			if (!currentGroup.length) return;
			currentIndex = (index + currentGroup.length) % currentGroup.length;
			var link = currentGroup[currentIndex];
			var thumb = link.querySelector("img");
			imgEl.src = link.getAttribute("href");
			imgEl.alt = (thumb && thumb.alt) || link.getAttribute("title") || "Everdon Fete photo";
			counterEl.textContent =
				currentGroup.length > 1
					? "Item " + (currentIndex + 1) + " of " + currentGroup.length
					: "";
			var showArrows = currentGroup.length > 1 ? "" : "none";
			prevBtn.style.display = showArrows;
			nextBtn.style.display = showArrows;
		}

		function openLightbox(trigger) {
			var groupName = trigger.getAttribute("data-lightbox");
			currentGroup = triggers.filter(function (el) {
				return el.getAttribute("data-lightbox") === groupName;
			});
			currentIndex = currentGroup.indexOf(trigger);
			showImage(currentIndex);
			overlay.classList.add("is-open");
			document.body.style.overflow = "hidden";
			closeBtn.focus();
		}

		function closeLightbox() {
			overlay.classList.remove("is-open");
			document.body.style.overflow = "";
			imgEl.src = "";
		}

		triggers.forEach(function (link) {
			link.addEventListener("click", function (e) {
				e.preventDefault();
				openLightbox(link);
			});
		});

		prevBtn.addEventListener("click", function (e) {
			e.stopPropagation();
			showImage(currentIndex - 1);
		});

		nextBtn.addEventListener("click", function (e) {
			e.stopPropagation();
			showImage(currentIndex + 1);
		});

		closeBtn.addEventListener("click", closeLightbox);

		overlay.addEventListener("click", function (e) {
			if (e.target === overlay) closeLightbox();
		});

		document.addEventListener("keydown", function (e) {
			if (!overlay.classList.contains("is-open")) return;
			if (e.key === "Escape") closeLightbox();
			else if (e.key === "ArrowLeft") showImage(currentIndex - 1);
			else if (e.key === "ArrowRight") showImage(currentIndex + 1);
		});
	}

	document.addEventListener("DOMContentLoaded", function () {
		initMenu();
		initLightbox();
	});
})();
