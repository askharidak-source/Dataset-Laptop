// script.js — baca laptop_data.csv, tampilkan tabel & analisis kategori (merek, prosesor, RAM, storage)
// Pastikan file laptop_data.csv ada di folder yang sama.

const CSV_PATH = "laptop_data.csv";

// helper: parse numeric from strings like "16", "16 GB", "1.0", "9.5"
function parseNumberCell(val){
  if(val === undefined || val === null) return NaN;
  const s = String(val).trim();
  const cleaned = s.replace(/[^0-9.\-]/g, "");
  const n = parseFloat(cleaned);
  return isNaN(n) ? NaN : n;
}

function formatIDR(value){
  if(isNaN(value)) return "-";
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value);
}

function median(arr){
  const v = arr.filter(x=>!isNaN(x)).sort((a,b)=>a-b);
  if(v.length===0) return NaN;
  const m = v.length;
  return (m % 2 === 1) ? v[(m-1)/2] : (v[m/2 - 1] + v[m/2]) / 2;
}

// render raw table
function renderRawTable(headers, rows){
  const thead = document.getElementById("raw-thead");
  const tbody = document.getElementById("raw-tbody");
  thead.innerHTML = ""; tbody.innerHTML = "";

  const headRow = document.createElement("tr");
  headers.forEach(h => {
    const th = document.createElement("th");
    th.textContent = h;
    headRow.appendChild(th);
  });
  thead.appendChild(headRow);

  rows.forEach(row => {
    const tr = document.createElement("tr");
    headers.forEach(h => {
      const td = document.createElement("td");
      td.textContent = row[h] !== undefined ? row[h] : "";
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
}

// count frequencies
function freq(arr, keyFunc = v => v){
  const c = {};
  arr.forEach(val => {
    const k = keyFunc(val);
    c[k] = (c[k] || 0) + 1;
  });
  return c;
}

function sortNumericLabelKeys(obj){
  // keys like "4 GB", "8 GB", "1000 GB", "1 TB" -> sort by numeric part (GB assumed)
  return Object.keys(obj).sort((a,b)=>{
    const na = parseInt(a.replace(/[^0-9]/g,'')) || 0;
    const nb = parseInt(b.replace(/[^0-9]/g,'')) || 0;
    return na - nb;
  });
}

// make chart helper
function makeBarChart(ctx, labels, values, color='#3b82f6', title=''){
  return new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: title || 'Jumlah',
        data: values,
        backgroundColor: color,
      }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { display: false },
        title: { display: !!title, text: title }
      },
      scales: { y: { beginAtZero: true } }
    }
  });
}

function makePieChart(ctx, labels, values, title=''){
  const colors = labels.map((_,i) => i % 2 ? '#2563eb' : '#10b981');
  return new Chart(ctx, {
    type: 'pie',
    data: {
      labels,
      datasets: [{ data: values, backgroundColor: colors }]
    },
    options:{
      responsive:true,
      plugins:{ legend:{ position:'right', labels:{ color:'#e6eef8' }}, title:{display:!!title,text:title} }
    }
  });
}

// main loader
async function loadAndRender(){
  try{
    const res = await fetch(CSV_PATH);
    if(!res.ok) throw new Error("Gagal memuat CSV: " + res.status);
    const txt = await res.text();

    // parse CSV with PapaParse to array of objects
    const parsed = Papa.parse(txt, { header: true, skipEmptyLines: true });
    const data = parsed.data; // array of objects

    if(!data || data.length === 0){
      document.getElementById("raw-thead").innerHTML = "";
      document.getElementById("raw-tbody").innerHTML = "<tr><td>Tidak ada data</td></tr>";
      return;
    }

    // normalize header keys: we'll use exact header strings from file
    const headers = Object.keys(data[0]);

    // render raw table
    renderRawTable(headers, data);

    // get column names based on your CSV: No, Merek, Prosesor, RAM (GB), Storage (GB), Harga (juta Rp)
    // detect columns case-insensitive
    const lowerHeaders = headers.map(h=>h.toLowerCase());
    const idxMerek = lowerHeaders.findIndex(h => h.includes('merek') || h.includes('brand') || h.includes('company'));
    const idxCpu = lowerHeaders.findIndex(h => h.includes('prosesor') || h.includes('processor') || h.includes('cpu'));
    const idxRam = lowerHeaders.findIndex(h => h.includes('ram'));
    const idxStorage = lowerHeaders.findIndex(h => h.includes('storage') || h.includes('ssd') || h.includes('hdd') || h.includes('penyimpanan'));
    const idxHarga = lowerHeaders.findIndex(h => h.includes('harga') || h.includes('price'));

    // build arrays
    const brands = data.map(r => {
      const k = idxMerek !== -1 ? r[headers[idxMerek]] : (r['Merek'] || r['merek'] || '');
      return (k === undefined || k === null) ? 'Unknown' : String(k).trim();
    });

    const cpus = data.map(r => {
      const k = idxCpu !== -1 ? r[headers[idxCpu]] : (r['Prosesor'] || r['prosesor'] || '');
      return (k === undefined || k === null) ? 'Unknown' : String(k).trim();
    });

    const rams = data.map(r => {
      const raw = idxRam !== -1 ? r[headers[idxRam]] : (r['RAM (GB)'] || r['RAM'] || r['ram']);
      const num = parseNumberCell(raw);
      return isNaN(num) ? 'Unknown' : `${Math.round(num)} GB`;
    });

    const storages = data.map(r => {
      const raw = idxStorage !== -1 ? r[headers[idxStorage]] : (r['Storage (GB)'] || r['Storage'] || r['storage']);
      if(raw === undefined || raw === null) return 'Unknown';
      const s = String(raw).trim().toUpperCase();
      if(s.includes('TB')){
        const n = parseNumberCell(s);
        return isNaN(n) ? 'Unknown' : `${n} TB`;
      } else {
        const n = parseNumberCell(s);
        return isNaN(n) ? 'Unknown' : `${Math.round(n)} GB`;
      }
    });

    // handle price: if header contains 'juta' treat values as juta -> multiply 1e6
    const hargaRawVals = data.map(r => {
      const raw = idxHarga !== -1 ? r[headers[idxHarga]] : (r['Harga (juta Rp)'] || r['Harga'] || r['price']);
      return raw;
    });
    let hargaNums = hargaRawVals.map(v => parseNumberCell(v));
    if(idxHarga !== -1 && String(headers[idxHarga]).toLowerCase().includes('juta')){
      hargaNums = hargaNums.map(v => isNaN(v) ? NaN : v * 1000000);
    }

    // KPIs
    const validPrices = hargaNums.filter(x => !isNaN(x));
    const meanPrice = validPrices.length ? Math.round(validPrices.reduce((a,b)=>a+b,0)/validPrices.length) : NaN;
    const medianPrice = median(validPrices);
    const minPrice = validPrices.length ? Math.min(...validPrices) : NaN;
    const maxPrice = validPrices.length ? Math.max(...validPrices) : NaN;

    document.getElementById("count-rows").innerText = data.length;
    document.getElementById("mean-price").innerText = isNaN(meanPrice) ? "-" : formatIDR(meanPrice);
    document.getElementById("median-price").innerText = isNaN(medianPrice) ? "-" : formatIDR(Math.round(medianPrice));
    document.getElementById("range-price").innerText = (isNaN(minPrice) || isNaN(maxPrice)) ? "-" : `${formatIDR(minPrice)} — ${formatIDR(maxPrice)}`;

    // frequency counts
    const brandCounts = freq(brands, v => v);
    const cpuCounts = freq(cpus, v => v);
    const ramCounts = freq(rams, v => v);
    const storCounts = freq(storages, v => v);

    // render frequency tables (top sorted)
    function renderFreqSimple(counts, containerId){
      const entries = Object.entries(counts).sort((a,b)=>b[1]-a[1]);
      const container = document.getElementById(containerId);
      let html = "<table><thead><tr><th>Nilai</th><th>Jumlah</th><th>%</th></tr></thead><tbody>";
      const total = entries.reduce((s,e)=>s+e[1],0) || 1;
      entries.forEach(([k,v]) => {
        html += `<tr><td>${k}</td><td>${v}</td><td>${((v/total)*100).toFixed(1)}%</td></tr>`;
      });
      html += "</tbody></table>";
      container.innerHTML = html;
    }

    renderFreqSimple(brandCounts, "brand-table");
    renderFreqSimple(cpuCounts, "cpu-table");
    renderFreqSimple(ramCounts, "ram-table");
    renderFreqSimple(storCounts, "storage-table");

    // prepare chart data
    // brand: show top 10
    const brandEntries = Object.entries(brandCounts).sort((a,b)=>b[1]-a[1]);
    const brandTop = brandEntries.slice(0, 10);
    const brandLabels = brandTop.map(e=>e[0]);
    const brandVals = brandTop.map(e=>e[1]);
    makePieChart(document.getElementById("brandChart").getContext('2d'), brandLabels, brandVals, 'Distribusi Merek (Top 10)');

    // cpu: top 10
    const cpuEntries = Object.entries(cpuCounts).sort((a,b)=>b[1]-a[1]).slice(0,10);
    const cpuLabels = cpuEntries.map(e=>e[0]);
    const cpuVals = cpuEntries.map(e=>e[1]);
    makeBarChart(document.getElementById("cpuChart").getContext('2d'), cpuLabels, cpuVals, '#7c3aed', 'Prosesor (Top 10)');

    // ram: sort numeric by GB
    const ramLabelsSorted = sortNumericLabelKeys(ramCounts);
    const ramVals = ramLabelsSorted.map(k => ramCounts[k]);
    makeBarChart(document.getElementById("ramChart").getContext('2d'), ramLabelsSorted, ramVals, '#2563eb', 'Distribusi RAM (GB)');

    // storage: try to sort numeric by GB/TB (we'll convert TB to big numbers for sorting label order)
    const storLabels = Object.keys(storCounts);
    // create a numeric key for sorting: TB -> value*1000
    const storKeyNums = storLabels.map(l => {
      if(l.toUpperCase().includes('TB')) return {label:l, n: (parseInt(l.replace(/[^0-9]/g,''))||0) * 1000};
      return {label:l, n: (parseInt(l.replace(/[^0-9]/g,''))||0)};
    }).sort((a,b)=>a.n - b.n);
    const storLabelsSorted = storKeyNums.map(s=>s.label);
    const storVals = storLabelsSorted.map(k => storCounts[k]);
    makeBarChart(document.getElementById("storageChart").getContext('2d'), storLabelsSorted, storVals, '#10b981', 'Distribusi Storage');

    // animate-in
    const observer = new IntersectionObserver(entries => {
      entries.forEach(en => { if(en.isIntersecting) en.target.classList.add('inview'); });
    }, { threshold: 0.12 });
    document.querySelectorAll('[data-animate]').forEach(el => observer.observe(el));

  }catch(err){
    console.error(err);
    document.getElementById("raw-tbody").innerHTML = "<tr><td>Gagal memuat data. Pastikan file <code>laptop_data.csv</code> ada di folder yang sama dan buka lewat Live Server.</td></tr>";
  }
}

loadAndRender();