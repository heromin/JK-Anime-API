const express = require('express');
const router = express.Router();
const api = require('../api');

router.get('/latestAnimes' , (req , res) =>{
  api.latestAnimeAdded()
    .then(animes =>{
      res.status(200).json({
        animes
      });
    }).catch((err) =>{
      console.error(err);
      res.status(500).json({ error: "Failed to fetch latest animes", details: err.message });
    });
});

router.get('/ovas/:page' , (req , res) =>{
  const page = req.params.page;
  api.getAnimeOvas(page)
    .then(ovas =>{
      res.status(200).json({
        ovas
      });
    }).catch((err) =>{
      console.error(err);
      res.status(500).json({ error: "Failed to fetch ovas", details: err.message });
    });
});

router.get('/movies/:page' , (req , res) =>{
  const page = req.params.page;
  api.getAnimeMovies(page)
    .then(movies =>{
      res.status(200).json({
        movies
      });
    }).catch((err) =>{
      console.error(err);
      res.status(500).json({ error: "Failed to fetch movies", details: err.message });
    });
});

router.get('/genres/:genre/:page' , (req , res) =>{
  let gender = req.params.genre.toLowerCase();
  let page = req.params.page;
  api.getAnimesByGender(gender , page)
    .then(animes =>{
      res.status(200).json({
        animes
      });
    });
});

router.get('/letter/:letter/:page', (req , res) => {
  const letter= req.params.letter.toUpperCase();
  const page = req.params.page;
  api.getAnimesListByLetter(letter , page)
    .then(animes => {
      res.status(200).json({
        animes
      });
    }).catch((err) => {
      console.error(err);
      res.status(500).json({ error: "Failed to fetch by letter", details: err.message });
    });
});

router.get('/search/:title', (req , res) => {
  const title = req.params.title;
  api.searchAnime(title)
    .then(animes => {
      res.status(200).json({
        animes
      });
    }).catch((err) =>{
      console.error(err);
      res.status(500).json({ error: "Failed to search anime", details: err.message });
    });
});

router.get('/video/:id/:chapter', (req , res) => {
  const id = req.params.id;
  const chapter = req.params.chapter;
  api.getAnimeVideoByServer(id , chapter)
    .then(video => {
      res.status(200).json({
        video
      });
    }).catch((err) =>{
      console.error(err);
      res.status(500).json({ error: "Failed to scrape video", details: err.message });
    });
});

router.get('/schedule/:day', (req , res) => {
  const day = req.params.day;
  api.schedule(day)
    .then(schedule => {
      res.status(200).json({
        schedule
      });
    }).catch((err) =>{
      console.error(err);
      res.status(500).json({ error: "Failed to fetch schedule", details: err.message });
    });
});


module.exports = router;