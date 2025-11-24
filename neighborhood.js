// ==UserScript==
// @name         Funda Neighborhood Info
// @namespace    http://tampermonkey.net/
// @version      1.9
// @description  Display detailed demographic, housing, energy, and socio-economic data on Funda and Pararius with visual diagrams.
// @author       S
// @match        https://www.funda.nl/detail/*
// @match        https://www.pararius.nl/appartement-te-huur/*
// @match        https://www.pararius.nl/studio-te-huur/*
// @match        https://www.pararius.nl/huis-te-huur/*
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    // --- 1. CSS STYLES ---
    const styles = `
        #nln-widget {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            position: fixed;
            bottom: 20px;
            right: 20px;
            z-index: 9999;
            width: 390px;
            max-height: 60vh;
            background: rgba(255, 255, 255, 0.98);
            backdrop-filter: blur(10px);
            border-radius: 12px;
            box-shadow: 0 10px 30px rgba(0, 0, 0, 0.15), 0 1px 3px rgba(0,0,0,0.1);
            border: 1px solid rgba(0,0,0,0.05);
            transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
            display: flex;
            flex-direction: column;
            overflow: hidden;
            font-size: 13px;
            color: #333;
        }

        #nln-widget[data-collapsed="true"] {
            width: 48px;
            height: 48px;
            border-radius: 50%;
            cursor: pointer;
            padding: 0;
            background: #fff;
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        }

        #nln-widget[data-collapsed="true"] #nln-content { display: none !important; }
        #nln-widget[data-collapsed="true"] #nln-header {
            height: 100%; width: 100%; padding: 0; border: none;
            justify-content: center; background: transparent;
        }
        #nln-widget[data-collapsed="true"] .nln-header-text { display: none; }
        #nln-widget[data-collapsed="true"] .nln-toggle-icon { transform: rotate(180deg); }

        #nln-header {
            padding: 12px 16px;
            background: #fff;
            border-bottom: 1px solid #eee;
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-weight: 700;
            color: #1a1a1a;
            cursor: pointer;
            user-select: none;
            transition: background 0.2s;
        }
        #nln-header:hover { background: #f9fafb; }

        #nln-content {
            overflow-y: auto;
            flex: 1;
            padding: 0;
            opacity: 1;
        }
        #nln-content::-webkit-scrollbar { width: 6px; }
        #nln-content::-webkit-scrollbar-track { background: transparent; }
        #nln-content::-webkit-scrollbar-thumb { background-color: #ddd; border-radius: 3px; }

        .nln-section { padding: 12px 16px; border-bottom: 1px solid #f0f0f0; }
        .nln-section-title {
            text-transform: uppercase; font-size: 11px; letter-spacing: 0.5px;
            font-weight: 700; color: #888; margin-bottom: 8px; display: flex; align-items: center;
        }
        .nln-section-title::before {
            content: ''; display: inline-block; width: 8px; height: 8px;
            border-radius: 50%; margin-right: 8px; background-color: var(--section-color, #ccc);
        }

        .nln-row {
            display: flex; justify-content: space-between; align-items: center;
            margin-bottom: 5px; line-height: 1.4;
        }
        .nln-label { color: #555; flex: 1; padding-right: 10px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .nln-data-group { text-align: right; display: flex; align-items: center; gap: 6px; justify-content: flex-end; }
        .nln-value { font-weight: 600; color: #111; white-space: nowrap; }
        .nln-year-badge {
            font-size: 9px; background: #f0f2f5; color: #777;
            padding: 1px 4px; border-radius: 4px; font-family: monospace; border: 1px solid #e1e4e8;
            align-self: center;
        }

        /* Chart Styles */
        .nln-bar-wrapper { display: flex; align-items: center; gap: 8px; flex: 0 0 auto; }
        .nln-bar-bg { width: 50px; height: 5px; background-color: #eee; border-radius: 3px; overflow: hidden; display: inline-block; }
        .nln-bar-fill { height: 100%; border-radius: 3px; transition: width 0.5s ease-out; }

        /* External Link Style */
        .nln-ext-link {
            display: inline-block;
            margin-top: 8px;
            font-size: 11px;
            color: #0ea5e9;
            text-decoration: none;
            font-weight: 600;
            border: 1px solid rgba(14, 165, 233, 0.2);
            padding: 4px 8px;
            border-radius: 4px;
            background: rgba(14, 165, 233, 0.05);
            transition: all 0.2s;
        }
        .nln-ext-link:hover {
            background: rgba(14, 165, 233, 0.1);
            border-color: rgba(14, 165, 233, 0.4);
        }
    `;

    const styleSheet = document.createElement("style");
    styleSheet.innerText = styles;
    document.head.appendChild(styleSheet);


    // --- 2. DATA FETCHING & NORMALIZATION ---

    async function fetchNeighbourhoodMeta(zipCode) {
        const parameters = { q: zipCode, fq: "type:adres", rows: 1 };
        const urlParametersString = new URLSearchParams(parameters).toString();
        try {
            const response = await fetch(`https://api.pdok.nl/bzk/locatieserver/search/v3_1/free?${urlParametersString}`);
            const responseJson = await response.json();
            const { buurtcode, buurtnaam, gemeentenaam } = responseJson.response.docs[0];
            if (!buurtcode) return { error: `No data for ${zipCode}` };
            return { neighbourhoodCode: buurtcode, neighbourhoodName: buurtnaam, municipalityName: gemeentenaam };
        } catch (error) {
            return { error: `Fetch error: ${error}` };
        }
    }

    function extractPostalCode() {
        let postalCodeElement;
        if (window.location.hostname.includes('funda.nl')) {
            postalCodeElement = document.querySelector('#about > div > div > div.relative.flex.justify-between > h1 > span.text-neutral-40');
        } else if (window.location.hostname.includes('pararius.nl')) {
            postalCodeElement = document.querySelector('.listing-detail-summary__location');
        }
        if (postalCodeElement) {
            const match = postalCodeElement.textContent.match(/\b\d{4}\s?[A-Z]{2}\b/);
            return match ? match[0].replace(/\s+/g, '') : null;
        }
        return null;
    }

    function extractAddress() {
        let el;
        if (window.location.hostname.includes('funda.nl')) {
            el = document.querySelector('#about > div > div > div.relative.flex.justify-between > h1 > span.block.text-2xl.font-bold.md\\:text-3xl.lg\\:text-4xl');
        } else if (window.location.hostname.includes('pararius.nl')) {
            el = document.querySelector('.listing-detail-summary__title');
        }
        return el ? el.textContent.trim() : null;
    }

    function slugify(text) {
        if (!text) return '';
        return text.toString().toLowerCase().trim().replace(/\s+/g, '-');
    }

    function getWoningStatsUrl(city, zip, address) {
        if (!city || !zip || !address) return null;
        // Construct: https://woningstats.nl/verwachte-verkoopprijs/eindhoven/5629ns/nabucco-25
        return `https://woningstats.nl/verwachte-verkoopprijs/${slugify(city)}/${slugify(zip)}/${slugify(address)}`;
    }

    function normalizeData(rawData) {
        if (!rawData) return null;
        const cleanData = {};
        Object.keys(rawData).forEach(key => {
            const cleanKey = key.replace(/_[0-9]+$/, '');
            cleanData[cleanKey] = rawData[key];
        });
        return cleanData;
    }

    async function fetchDataForYear(neighbourhoodCode, year) {
        const datasetCodes = {
            2015: '83220NED', 2016: '83487NED', 2017: '83765NED', 2018: '84286NED',
            2019: '84583NED', 2020: '84799NED', 2021: '85039NED', 2022: '85318NED',
            2023: '85618NED', 2024: '85984NED', 2025: '86165NED'
        };
        const code = datasetCodes[year];
        if (!code) return null;
        try {
            const response = await fetch(`https://opendata.cbs.nl/ODataApi/OData/${code}/TypedDataSet?$filter=WijkenEnBuurten eq '${neighbourhoodCode}'`);
            const data = await response.json();
            return normalizeData(data.value[0]);
        } catch (error) { return null; }
    }

    async function fetchLatestValidData(neighbourhoodCode) {
        const years = [2025, 2024, 2023, 2022];
        const dataByYear = {};
        for (const year of years) {
            const data = await fetchDataForYear(neighbourhoodCode, year);
            if (data) {
                Object.keys(data).forEach(key => {
                    if (!dataByYear[key] && data[key] !== null && data[key] !== undefined) {
                        dataByYear[key] = { value: data[key], year: year };
                    }
                });
            }
        }
        return dataByYear;
    }

    // --- 3. FORMATTING HELPERS ---
    function val(obj) { return obj && obj.value !== undefined ? obj.value : 0; }
    function hasVal(obj) { return obj && obj.value !== undefined && obj.value !== null; }
    function raw(obj) { return !hasVal(obj) ? { value: '-', year: '' } : { value: obj.value.toLocaleString('nl-NL'), year: obj.year }; }
    function suffix(obj, str) { return !hasVal(obj) ? { value: '-', year: '' } : { value: obj.value.toLocaleString('nl-NL') + str, year: obj.year }; }
    function money(obj, multiplyBy = 1) { return !hasVal(obj) ? { value: '-', year: '' } : { value: '€' + (obj.value * multiplyBy).toLocaleString('nl-NL'), year: obj.year }; }
    function pct(obj) { return !hasVal(obj) ? { value: "-", year: '', isPercent: false } : { value: obj.value + "%", rawValue: obj.value, year: obj.year, isPercent: true }; }
    function calcPct(subObj, totalObj) {
        const sub = val(subObj);
        const total = val(totalObj);
        const year = subObj ? subObj.year : (totalObj ? totalObj.year : '');
        if (total === 0 || !hasVal(subObj)) return { value: "-", year: year, isPercent: false };
        const percentage = Math.round(sub / total * 100);
        return { value: percentage + "%", rawValue: percentage, year: year, isPercent: true };
    }
    function wozWithChange(current, previous) {
        const base = money(current, 1);
        if (!previous || !hasVal(previous) || !hasVal(current)) return base;
        const prevVal = val(previous);
        if (prevVal === 0) return base;
        const diffPct = Math.round(((val(current) - prevVal) / prevVal) * 100);
        const diffStr = (diffPct >= 0 ? '+' : '') + diffPct + '%';
        return { value: `${base.value} (${diffStr})`, year: base.year };
    }

    async function fetchWozValues(address, postalCode) {
        if (!address || !postalCode) return null;
        const query = `${address}, ${postalCode}`;
        try {
            const suggestRes = await fetch(`https://api.pdok.nl/bzk/locatieserver/search/v3_1/suggest?q=${encodeURIComponent(query)}&rows=10`);
            const suggestJson = await suggestRes.json();
            const suggestDocs = suggestJson.response?.docs || [];
            if (!suggestDocs.length) return null;
            const best = suggestDocs.reduce((acc, doc) => (!acc || (doc.score ?? 0) > (acc.score ?? 0)) ? doc : acc, null);
            if (!best?.id) return null;
            const lookupRes = await fetch(`https://api.pdok.nl/bzk/locatieserver/search/v3_1/lookup?fl=*&id=${best.id}`);
            const lookupJson = await lookupRes.json();
            const lookupDoc = lookupJson.response?.docs?.[0];
            const nummerAanduiding = lookupDoc?.nummeraanduiding_id || lookupDoc?.nummeraanduiding || lookupDoc?.id;
            if (!nummerAanduiding) return null;
            const wozRes = await fetch(`https://api.kadaster.nl/lvwoz/wozwaardeloket-api/v1/wozwaarde/nummeraanduiding/${encodeURIComponent(nummerAanduiding)}`);
            if (!wozRes.ok) return null;
            const wozJson = await wozRes.json();
            const entries = Array.isArray(wozJson?.wozWaarden) ? wozJson.wozWaarden : Array.isArray(wozJson) ? wozJson : (wozJson ? [wozJson] : []);
            const normalized = entries.map(entry => {
                const value = entry?.vastgesteldeWaarde ?? entry?.wozwaarde ?? null;
                const peildatum = entry?.peildatum || entry?.waardepeildatum;
                let year = '';
                if (peildatum) {
                    const parsed = new Date(peildatum);
                    if (!isNaN(parsed)) year = parsed.getFullYear();
                }
                return value === null || value === undefined ? null : { value, year };
            }).filter(Boolean).sort((a, b) => (b.year || 0) - (a.year || 0));
            if (!normalized.length) return null;
            const seenYears = new Set();
            const distinct = [];
            for (const item of normalized) {
                if (item.year && seenYears.has(item.year)) continue;
                if (item.year) seenYears.add(item.year);
                distinct.push(item);
            }
            return distinct;
        } catch (error) { return null; }
    }

    // --- 4. RENDER UI ---

    function renderSections(meta, data, content, wozDataList, woningStatsUrl) {
        const addSection = (title, fields, accentColor, extraHtml = '') => {
            const validFields = fields.filter(f => f.value && f.value.value !== '-');
            // If we have extraHtml (like the link) but no fields, we usually still want to show it,
            // but typical usage implies data exists. If WOZ is empty but we have a link, we might show it.
            if (validFields.length === 0 && !extraHtml) return;

            const section = document.createElement('div');
            section.className = 'nln-section';
            section.style.setProperty('--section-color', accentColor);

            let html = `<div class="nln-section-title">${title}</div>`;

            validFields.forEach(field => {
                const dataObj = field.value;
                const displayYear = dataObj.year ? `<span class="nln-year-badge">${dataObj.year}</span>` : '';
                let valueHtml = '';
                if (dataObj.isPercent && typeof dataObj.rawValue === 'number') {
                    valueHtml = `
                        <div class="nln-bar-wrapper">
                            <div class="nln-bar-bg"><div class="nln-bar-fill" style="width: ${dataObj.rawValue}%; background-color: ${accentColor}"></div></div>
                            <span class="nln-value">${dataObj.value}</span>
                        </div>`;
                } else {
                    valueHtml = `<span class="nln-value">${dataObj.value}</span>`;
                }
                html += `
                    <div class="nln-row">
                        <span class="nln-label">${field.label}</span>
                        <div class="nln-data-group">${valueHtml}${displayYear}</div>
                    </div>`;
            });

            if (extraHtml) {
                html += `<div style="text-align:right;">${extraHtml}</div>`;
            }

            section.innerHTML = html;
            content.appendChild(section);
        };

        const wozDisplayList = (wozDataList && wozDataList.length) ? wozDataList.slice(0, 3) : [];
        const wozFields = wozDisplayList.length
            ? wozDisplayList.map((item, index) => {
                const prev = wozDataList[index + 1]; // use full list so oldest displayed can still compare
                return { label: 'WOZ Value', value: wozWithChange(item, prev) };
            })
            : [];
        let wozExtra = '';
        if (woningStatsUrl) {
            wozExtra = `<a href="${woningStatsUrl}" target="_blank" class="nln-ext-link">View Value Trends ↗</a>`;
        }
        // Force show WOZ section if we have a link, even if no API data
        if (wozFields.length > 0 || wozExtra) {
            addSection('WOZ (Last 3 Years)', wozFields, '#0ea5e9', wozExtra);
        }

        addSection('Location & Population', [
            { label: 'Neighbourhood', value: { value: meta.neighbourhoodName, year: '' } },
            { label: 'Municipality', value: { value: meta.municipalityName, year: '' } },
            { label: 'Residents', value: raw(data.AantalInwoners) },
            { label: 'Density', value: suffix(data.Bevolkingsdichtheid, ' /km²') },
            { label: 'Men', value: calcPct(data.Mannen, data.AantalInwoners) },
            { label: 'Women', value: calcPct(data.Vrouwen, data.AantalInwoners) },
            { label: 'Births', value: raw(data.GeboorteTotaal) },
            { label: 'Deaths', value: raw(data.SterfteTotaal) }
        ], '#6366f1');

        addSection('Housing & Stock', [
            { label: 'Total Homes', value: raw(data.Woningvoorraad) },
            { label: 'WOZ Value (Avg)', value: money(data.GemiddeldeWOZWaardeVanWoningen, 1000) },
            { label: 'Owner Occupied', value: pct(data.Koopwoningen) },
            { label: 'Rental Total', value: pct(data.HuurwoningenTotaal) },
            { label: '- Corp. Rental', value: pct(data.InBezitWoningcorporatie) },
            { label: '- Private Rental', value: pct(data.InBezitOverigeVerhuurders) },
            { label: 'Built pre-2015', value: pct(data.BouwjaarMeerDanTienJaarGeleden) },
            { label: 'Built post-2015', value: pct(data.BouwjaarAfgelopenTienJaar) },
            { label: 'Single Family', value: pct(data.PercentageEengezinswoning) },
            { label: 'Multi Family', value: pct(data.PercentageMeergezinswoning) },
            { label: 'Vacant', value: raw(data.OnbewoondeWoningen) }
        ], '#8b5cf6');

        addSection('Age Groups', [
            { label: '0-14 years', value: calcPct(data.k_0Tot15Jaar, data.AantalInwoners) },
            { label: '15-24 years', value: calcPct(data.k_15Tot25Jaar, data.AantalInwoners) },
            { label: '25-44 years', value: calcPct(data.k_25Tot45Jaar, data.AantalInwoners) },
            { label: '45-64 years', value: calcPct(data.k_45Tot65Jaar, data.AantalInwoners) },
            { label: '65+ years', value: calcPct(data.k_65JaarOfOuder, data.AantalInwoners) }
        ], '#f59e0b');

        addSection('Households', [
            { label: 'Total Households', value: raw(data.HuishoudensTotaal) },
            { label: 'Avg Size', value: raw(data.GemiddeldeHuishoudensgrootte) },
            { label: 'Single Person', value: raw(data.Eenpersoonshuishoudens) },
            { label: 'With Kids', value: raw(data.HuishoudensMetKinderen) },
            { label: 'No Kids', value: raw(data.HuishoudensZonderKinderen) },
            { label: 'Married', value: raw(data.Gehuwd) },
            { label: 'Unmarried', value: raw(data.Ongehuwd) }
        ], '#ec4899');

        addSection('Background', [
            { label: 'Dutch', value: calcPct(data.Nederland, data.AantalInwoners) },
            { label: 'Western Immigrant', value: calcPct(data.EuropaExclusiefNederland, data.AantalInwoners) },
            { label: 'Non-Western Immigrant', value: calcPct(data.BuitenEuropa, data.AantalInwoners) }
        ], '#ef4444');

        addSection('Energy & Sustainability', [
            { label: 'Electricity Usage', value: suffix(data.GemiddeldeElektriciteitslevering, ' kWh') },
            { label: 'Gas Usage', value: suffix(data.GemiddeldAardgasverbruik, ' m³') },
            { label: 'Solar Power Homes', value: pct(data.WoningenMetZonnestroom) },
            { label: 'Electric Heating', value: pct(data.WoningenHoofdzElektrVerwarmd) },
            { label: 'Gas-free Homes', value: raw(data.AardgasvrijeWoningen) },
            { label: 'Electric Cars Back', value: raw(data.GemiddeldeElektriciteitsteruglevering) }
        ], '#10b981');

        addSection('Income & Work', [
            { label: 'Income - Resident', value: money(data.GemiddeldInkomenPerInwoner, 1000) },
            { label: 'Income - Recipient', value: money(data.GemiddeldInkomenPerInkomensontvanger, 1000) },
            { label: 'Low Income HH', value: pct(data.k_40HuishoudensMetLaagsteInkomen) },
            { label: 'High Income HH', value: pct(data.k_20HuishoudensMetHoogsteInkomen) },
            { label: 'Social Assistance', value: raw(data.PersonenPerSoortUitkeringBijstand) },
            { label: 'Unemployment (WW)', value: raw(data.PersonenPerSoortUitkeringWW) },
            { label: 'Disability (AO)', value: raw(data.PersonenPerSoortUitkeringAO) },
            { label: 'Pension (AOW)', value: raw(data.PersonenPerSoortUitkeringAOW) }
        ], '#06b6d4');

        addSection('Mobility & Proximity', [
            { label: 'Cars Total', value: raw(data.PersonenautoSTotaal) },
            { label: 'Cars/Household', value: raw(data.PersonenautoSPerHuishouden) },
            { label: 'Motorcycles', value: raw(data.Motorfietsen) },
            { label: 'Dist. Supermarket', value: suffix(data.AfstandTotGroteSupermarkt, ' km') },
            { label: 'Dist. GP', value: suffix(data.AfstandTotHuisartsenpraktijk, ' km') },
            { label: 'Dist. School', value: suffix(data.AfstandTotSchool, ' km') },
            { label: 'Schools < 3km', value: raw(data.ScholenBinnen3Km) },
            { label: 'Public Chargers', value: raw(data.AantalPubliekeLaadpalen) }
        ], '#3b82f6');
    }

    async function displayNeighbourhoodInfo() {
        const container = document.createElement('div');
        container.id = 'nln-widget';
        container.dataset.collapsed = "true";

        const header = document.createElement('div');
        header.id = 'nln-header';
        header.innerHTML = `
            <span class="nln-header-text">Neighborhood Stats</span>
            <svg class="nln-toggle-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
        `;
        container.appendChild(header);

        const content = document.createElement('div');
        content.id = 'nln-content';
        content.innerHTML = `<div style="padding:20px;">Click to load neighborhood data</div>`;
        container.appendChild(content);

        let dataLoaded = false;

        async function loadDataOnce() {
            if (dataLoaded) return;
            dataLoaded = true;
            content.innerHTML = `<div style="padding:20px;">Loading...</div>`;

            const address = extractAddress();
            const zipCode = extractPostalCode();
            if (!zipCode) {
                content.innerHTML = `<div style="padding:20px; color:red;">Postal code not found on this page.</div>`;
                return;
            }

            const [meta, wozDataList] = await Promise.all([
                fetchNeighbourhoodMeta(zipCode),
                fetchWozValues(address, zipCode)
            ]);
            if (meta.error) {
                content.innerHTML = `<div style="padding:20px; color:red;">${meta.error}</div>`;
                return;
            }

            // Generate external link
            const woningStatsUrl = getWoningStatsUrl(meta.municipalityName, zipCode, address);

            const data = await fetchLatestValidData(meta.neighbourhoodCode);
            if (!data) {
                content.innerHTML = `<div style="padding:20px; color:red;">No data available for this area.</div>`;
                return;
            }

            content.innerHTML = '';
            renderSections(meta, data, content, wozDataList, woningStatsUrl);
        }

        header.onclick = () => {
            const isCollapsed = container.dataset.collapsed === 'true';
            container.dataset.collapsed = (!isCollapsed).toString();
            if (isCollapsed) {
                loadDataOnce();
            }
        };

        document.body.appendChild(container);
    }

    displayNeighbourhoodInfo();
})();
