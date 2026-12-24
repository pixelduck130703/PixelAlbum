'use strict';
// Resolve only IDs actually observed in Pancake. Names from /users are
// authoritative; a report group or an order can supply a missing name.
// No customer data, account secrets or inferred warehouse membership is stored.
const validId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id) && id !== '__unassigned__';
const groupId = value => value == null ? '' : typeof value === 'object'
  ? String(value.id ?? value.user_id ?? '') : String(value);
const cleanName = value => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, 200) : '';
const knownName = name => cleanName(name) && !name.startsWith('Nhân viên ngoài danh sách (');
function nameFromGroup(group, id) {
  if (!group || typeof group !== 'object' || groupId(group) !== id) return '';
  return cleanName(group.name);
}
function orderName(order, id) {
  const user = order?.marketer;
  if (groupId(user) !== id || (order.pke_mkter != null && groupId(order.pke_mkter) !== id)) return '';
  return nameFromGroup(user, id);
}
function createMarketingIdentityResolver({request, now = Date.now, maxRequests = 4, budgetMs = 60000} = {}) {
  let shopKey = '', budgetStart = null, calls = 0, pending = null;
  const names = new Map(), cursors = new Map();
  const cache = (id, name) => {
    if (!validId(id) || !knownName(name)) return;
    if (names.size >= 2048 && !names.has(id)) names.delete(names.keys().next().value);
    names.set(id, {name, until: now()+3600000});
  };
  const lookup = id => {
    const item = names.get(id);
    return item && item.until > now() ? item.name : '';
  };
  function reset(shop) {
    if (shop === shopKey) return;
    shopKey=shop; names.clear(); cursors.clear(); budgetStart=null; calls=0;
  }
  async function resolve(raw, employees, shop) {
    reset(shop);
    const byId = new Map(employees.map(person=>[person.id, person]));
    const days = new Map();
    for (const row of raw) {
      const group = row?.['User.id'], id = groupId(group);
      if (!validId(id) || (!row.success || (!row.success.order_count && !row.success.price && !row.success.shipping_fee))) continue;
      if (byId.has(id)) continue;
      const supplied = nameFromGroup(group,id);
      if (supplied) cache(id,supplied);
      const date = row['Time.day'];
      if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date))) {
        if (!days.has(date)) days.set(date,new Set());
        days.get(date).add(id);
      }
    }
    const unresolved = () => [...days.values()].some(ids=>[...ids].some(id=>!lookup(id)));
    // Share a single bounded scan across reports (including simultaneous system/warehouse calls).
    // It is optional: a name lookup failure must never remove or delay the real report indefinitely.
    if (unresolved() && request) {
      if (pending) await pending;
      if (unresolved() && !pending) {
        if (now()-budgetStart>=budgetMs || budgetStart === null) {budgetStart=now();calls=0;}
        const selectedShop=shop;
        pending=(async()=>{
          const candidates=[...days.keys()].sort((a,b)=>b.localeCompare(a));
          let localCalls=0;
          for (const date of candidates) {
            if(calls>=maxRequests || localCalls>=2 || shopKey!==selectedShop) break;
            const wanted=days.get(date);
            if (![...wanted].some(id=>!lookup(id))) continue;
            let cursor=cursors.get(date);
            if(!cursor || cursor.until<=now()) cursor={page:1,until:now()+600000,done:false};
            if(cursor.done) continue;
            if(cursors.size>=128&&!cursors.has(date))cursors.delete(cursors.keys().next().value);
            cursors.set(date,cursor);
            const start=Math.floor(Date.parse(date+'T00:00:00+07:00')/1000);
            while(calls<maxRequests && localCalls<2 && !cursor.done && [...wanted].some(id=>!lookup(id))) {
              if(shopKey!==selectedShop) return;
              calls++;localCalls++;
              let orders;
              try { orders=await request('orders',[
                ['page_size','100'],['page_number',String(cursor.page)],
                ['updateStatus','inserted_at'],['startDateTime',String(start)],['endDateTime',String(start+86399)],
                ['option_sort','inserted_at_desc'],['include_removed','0'],['fields[]','marketer'],['fields[]','pke_mkter'],
              ],false,4000); } catch { return; }
              if(shopKey!==selectedShop) return;
              for(const order of orders) {
                const id=groupId(order?.marketer);
                if(validId(id)) cache(id,orderName(order,id));
              }
              cursor.page++;
              cursor.done=orders.length<100 || cursor.page>30;
            }
          }
        })();
        try {await pending;} finally {pending=null;}
      }
    }
    // Same ID, never a name-based join. Keep real group IDs even with no name.
    if(shopKey===shop) for(const ids of days.values()) for(const id of ids) {
      const name=lookup(id);
      if(name && !byId.has(id)) byId.set(id,{id,name,avatarUrl:null});
    }
    const counts = new Map();
    for (const person of byId.values()) counts.set(person.name,(counts.get(person.name)||0)+1);
    return [...byId.values()].map(person => counts.get(person.name)>1 ? {...person,name:`${person.name} (${person.id.slice(-8)})`} : person);
  }
  return {resolve};
}
module.exports={validId,groupId,cleanName,nameFromGroup,orderName,createMarketingIdentityResolver};
