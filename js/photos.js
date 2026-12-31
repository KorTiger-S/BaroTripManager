// 여행지 사진: 위키미디어 공용(Wikimedia Commons)에서 자유 이용 허락(퍼블릭 도메인, CC0, CC BY, CC BY-SA)인 사진을
// 골라 작게 줄여 icons/places/키.webp로 두었다. CC BY 계열은 출처를 밝혀야 하므로 여행 홈의 '여행지 사진 출처'에 보인다.
import { destsOf } from './discover.js';

// 키 → { title(파일 이름), author, license, licenseUrl, page(파일 설명 페이지) }
export const PHOTOS = {
  osaka: {"title": "力を合わせよう日本 2014 大阪 (12206068196).jpg", "author": "Kang-min Liu", "license": "CC BY 2.0", "licenseUrl": "https://creativecommons.org/licenses/by/2.0", "page": "https://commons.wikimedia.org/wiki/File:%E5%8A%9B%E3%82%92%E5%90%88%E3%82%8F%E3%81%9B%E3%82%88%E3%81%86%E6%97%A5%E6%9C%AC_2014_%E5%A4%A7%E9%98%AA_%2812206068196%29.jpg"},
  tokyo: {"title": "Skyscrapers of Shinjuku 2009 January.jpg", "author": "Morio", "license": "CC BY-SA 3.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/", "page": "https://commons.wikimedia.org/wiki/File:Skyscrapers_of_Shinjuku_2009_January.jpg"},
  fukuoka: {"title": "Fukuoka Tower October 2011 01.jpg", "author": "STA3816", "license": "CC BY-SA 3.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0", "page": "https://commons.wikimedia.org/wiki/File:Fukuoka_Tower_October_2011_01.jpg"},
  danang: {"title": "The Golden Bridge, Ba Na Hills, Vietnam.jpg", "author": "Ray in Manila", "license": "CC BY 2.0", "licenseUrl": "https://creativecommons.org/licenses/by/2.0", "page": "https://commons.wikimedia.org/wiki/File:The_Golden_Bridge%2C_Ba_Na_Hills%2C_Vietnam.jpg"},
  jeju: {"title": "Seongsan Ilchulbong from the air.jpg", "author": "Korea.net / Korean Culture and Information Service", "license": "CC BY-SA 2.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/2.0", "page": "https://commons.wikimedia.org/wiki/File:Seongsan_Ilchulbong_from_the_air.jpg"},
  busan: {"title": "Gwangan Bridge1.jpg", "author": "Glabb", "license": "퍼블릭 도메인", "licenseUrl": null, "page": "https://commons.wikimedia.org/wiki/File:Gwangan_Bridge1.jpg"},
  taipei: {"title": "Taipei 101 Firework 2021 - 50785077473.jpg", "author": "Artemas Liu", "license": "CC BY 2.0", "licenseUrl": "https://creativecommons.org/licenses/by/2.0", "page": "https://commons.wikimedia.org/wiki/File:Taipei_101_Firework_2021_-_50785077473.jpg"},
  bangkok: {"title": "Wat Arun from Chao Phraya River.jpg", "author": "Diliff", "license": "CC BY 2.5", "licenseUrl": "https://creativecommons.org/licenses/by/2.5", "page": "https://commons.wikimedia.org/wiki/File:Wat_Arun_from_Chao_Phraya_River.jpg"},
  okinawa: {"title": "Onna Okinawa Japan Cape-Manzamo-01.jpg", "author": "CEphoto, Uwe Aranas", "license": "CC BY-SA 3.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0", "page": "https://commons.wikimedia.org/wiki/File:Onna_Okinawa_Japan_Cape-Manzamo-01.jpg"},
  nhatrang: {"title": "Arriving in Nha Trang - Vietnam.jpg", "author": "bvi4092", "license": "CC BY 2.0", "licenseUrl": "https://creativecommons.org/licenses/by/2.0", "page": "https://commons.wikimedia.org/wiki/File:Arriving_in_Nha_Trang_-_Vietnam.jpg"},
  sapporo: {"title": "Odori Park (15982613668).jpg", "author": "redlegsfan21", "license": "CC BY-SA 2.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/2.0", "page": "https://commons.wikimedia.org/wiki/File:Odori_Park_%2815982613668%29.jpg"},
  kyoto: {"title": "Water reflection of Kinkaku-ji Temple a sunny day, Kyoto, Japan.jpg", "author": "Basile Morin", "license": "CC BY-SA 4.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0", "page": "https://commons.wikimedia.org/wiki/File:Water_reflection_of_Kinkaku-ji_Temple_a_sunny_day%2C_Kyoto%2C_Japan.jpg"},
  cebu: {"title": "Cebu downtown, capitol view from Tops Lookout (Cebu City; 09-06-2022).jpg", "author": "Patrickroque01", "license": "CC BY-SA 4.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0", "page": "https://commons.wikimedia.org/wiki/File:Cebu_downtown%2C_capitol_view_from_Tops_Lookout_%28Cebu_City%3B_09-06-2022%29.jpg"},
  guam: {"title": "Tumon Bay.JPG", "author": "Abasaa", "license": "퍼블릭 도메인", "licenseUrl": null, "page": "https://commons.wikimedia.org/wiki/File:Tumon_Bay.JPG"},
  hongkong: {"title": "Hong Kong Skyline Restitch - Dec 2007.jpg", "author": "Diliff", "license": "CC BY 3.0", "licenseUrl": "https://creativecommons.org/licenses/by/3.0", "page": "https://commons.wikimedia.org/wiki/File:Hong_Kong_Skyline_Restitch_-_Dec_2007.jpg"},
  singapore: {"title": "Supertree Grove, Gardens by the Bay, Singapore - 20120712-02.jpg", "author": "Shiny Things.", "license": "CC BY 2.0", "licenseUrl": "https://creativecommons.org/licenses/by/2.0", "page": "https://commons.wikimedia.org/wiki/File:Supertree_Grove%2C_Gardens_by_the_Bay%2C_Singapore_-_20120712-02.jpg"},
  phuquoc: {"title": "Bai-sao-phu-quoc-tuonglamphotos.jpg", "author": "Trantuonglam", "license": "CC BY-SA 4.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0", "page": "https://commons.wikimedia.org/wiki/File:Bai-sao-phu-quoc-tuonglamphotos.jpg"},
  chiangmai: {"title": "Phra That Doi Suthep 01.jpg", "author": "เทวประภาส มากคล้าย", "license": "CC BY 3.0", "licenseUrl": "https://creativecommons.org/licenses/by/3.0", "page": "https://commons.wikimedia.org/wiki/File:Phra_That_Doi_Suthep_01.jpg"},
  phuket: {"title": "Patong Beach (1).jpg", "author": "Wolfgang Holzem", "license": "CC BY-SA 4.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0", "page": "https://commons.wikimedia.org/wiki/File:Patong_Beach_%281%29.jpg"},
  bali: {"title": "Brantan Bali Pura-Ulun-Danu-Bratan-01.jpg", "author": "CEphoto, Uwe Aranas", "license": "CC BY-SA 3.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0", "page": "https://commons.wikimedia.org/wiki/File:Brantan_Bali_Pura-Ulun-Danu-Bratan-01.jpg"},
  hanoi: {"title": "Ho Hoan Kiem (13574475044).jpg", "author": "Bem photography", "license": "CC BY 2.0", "licenseUrl": "https://creativecommons.org/licenses/by/2.0", "page": "https://commons.wikimedia.org/wiki/File:Ho_Hoan_Kiem_%2813574475044%29.jpg"},
  gangneung: {"title": "Gyeongpo Beach 1.jpg", "author": "Christophe95", "license": "CC BY-SA 4.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0", "page": "https://commons.wikimedia.org/wiki/File:Gyeongpo_Beach_1.jpg"},
  gyeongju: {"title": "Geungnakjeon, Bulguksa 01.jpg", "author": "Bernard Gagnon", "license": "CC0", "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/deed.en", "page": "https://commons.wikimedia.org/wiki/File:Geungnakjeon%2C_Bulguksa_01.jpg"},
  yeosu: {"title": "Hyangiram hermitage 03.jpg", "author": "Tour Go: Tourism Knowledge Information System", "license": "공공누리 제1유형", "licenseUrl": "https://www.kogl.or.kr/info/licenseType1.do", "page": "https://commons.wikimedia.org/wiki/File:Hyangiram_hermitage_03.jpg"},
  jeonju: {"title": "Eunhaeng-ro.jpg", "author": "Minseong Kim", "license": "CC BY-SA 4.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0", "page": "https://commons.wikimedia.org/wiki/File:Eunhaeng-ro.jpg"},
  seoul: {"title": "광화문 월대.jpg", "author": "서울관광 아카이브", "license": "공공누리 제1유형", "licenseUrl": "https://www.kogl.or.kr/info/licenseType1.do", "page": "https://commons.wikimedia.org/wiki/File:%EA%B4%91%ED%99%94%EB%AC%B8_%EC%9B%94%EB%8C%80.jpg"},
  saipan: {"title": "Saipan.jpg", "author": "P. Miller, (Pdmiller)", "license": "퍼블릭 도메인", "licenseUrl": null, "page": "https://commons.wikimedia.org/wiki/File:Saipan.jpg"},
  boracay: {"title": "Boracay White Beach.png", "author": "Jhun Sacapano", "license": "CC BY-SA 4.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0", "page": "https://commons.wikimedia.org/wiki/File:Boracay_White_Beach.png"},
  kotakinabalu: {"title": "Kinabalu Sabah Borneo Kampong Kundasang 2.jpg", "author": "kallerna", "license": "CC BY-SA 4.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0", "page": "https://commons.wikimedia.org/wiki/File:Kinabalu_Sabah_Borneo_Kampong_Kundasang_2.jpg"},
  hawaii: {"title": "Waikiki Beach (2024)-L1004709.jpg", "author": "Frank Schulenburg", "license": "CC BY-SA 4.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0", "page": "https://commons.wikimedia.org/wiki/File:Waikiki_Beach_%282024%29-L1004709.jpg"},
  paris: {"title": "La Tour Eiffel vue de la Tour Saint-Jacques, Paris août 2014 (2).jpg", "author": "Yann Caradec", "license": "CC BY-SA 2.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/2.0", "page": "https://commons.wikimedia.org/wiki/File:La_Tour_Eiffel_vue_de_la_Tour_Saint-Jacques%2C_Paris_ao%C3%BBt_2014_%282%29.jpg"},
  rome: {"title": "Colosseo 2020.jpg", "author": "FeaturedPics", "license": "CC BY-SA 4.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0", "page": "https://commons.wikimedia.org/wiki/File:Colosseo_2020.jpg"},
  barcelona: {"title": "SF maig 2026.jpg", "author": "Canaan", "license": "CC BY-SA 4.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0", "page": "https://commons.wikimedia.org/wiki/File:SF_maig_2026.jpg"},
  london: {"title": "London - London Tower Bridge - 140806 171049.jpg", "author": "Barcex", "license": "CC BY-SA 3.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0", "page": "https://commons.wikimedia.org/wiki/File:London_-_London_Tower_Bridge_-_140806_171049.jpg"},
  swiss: {"title": "3818 - Riffelberg - Matterhorn viewed from Gornergratbahn.JPG", "author": "Andrew Bossi", "license": "CC BY-SA 2.5", "licenseUrl": "https://creativecommons.org/licenses/by-sa/2.5", "page": "https://commons.wikimedia.org/wiki/File:3818_-_Riffelberg_-_Matterhorn_viewed_from_Gornergratbahn.JPG"},
  sydney: {"title": "Sydney Opera House Sails.jpg", "author": "Roybb95", "license": "CC BY-SA 3.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/", "page": "https://commons.wikimedia.org/wiki/File:Sydney_Opera_House_Sails.jpg"},
};

export const photoOf = (key) => (PHOTOS[key] ? `icons/places/${key}.webp` : null);

// 일정이나 여행이 다녀온 첫 여행지의 사진. 없으면 null
export function photoFor(e) {
  const key = destsOf(e).find((k) => PHOTOS[k]);
  return key ? photoOf(key) : null;
}
