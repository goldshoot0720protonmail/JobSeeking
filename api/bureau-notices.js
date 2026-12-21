import {loadNotices} from "../scripts/bureauFeed.js";

export default async function handler(req,res){
    res.setHeader("Content-Type","application/json; charset=utf-8");
    try{
        const data=await loadNotices();
        res.setHeader("Cache-Control","public, max-age=0, s-maxage=900, stale-while-revalidate=3600");
        res.end(JSON.stringify(data));
    }catch{
        res.statusCode=503;
        res.end(JSON.stringify({error:"衛生局公告暫時無法更新"}));
    }
}
